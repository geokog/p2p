/**
 * Server-only: lists runs for one automation from the Kognitos REST API.
 * @see https://docs.kognitos.com/guides/api-reference/runs
 */

import { loadEnvConfig } from "@next/env";

// Ensure `.env.local` is merged into `process.env` (some dev/Turbopack paths omit it).
loadEnvConfig(process.cwd());

export type AutomationRunRow = {
  runId: string;
  status: string;
  /** ISO 8601 when the run reached a terminal state (completed/failed), else null */
  finishedAt: string | null;
};

/** Defaults match the staging automation URL provided for this project. */
const DEFAULT_API_BASE = "https://app.us-1.stg.kognitos.com";
const DEFAULT_ORGANIZATION_ID = "WSnn3S9kmdEGSEl2NRAzC";
const DEFAULT_WORKSPACE_ID = "zLUS9C5wvG6XZQLLrYMGO";
const DEFAULT_AUTOMATION_ID = "tr11jt5jBCZsvPlEvPs7D";

const MAX_PAGES = 50;

type ApiRun = {
  name?: string;
  create_time?: string;
  createTime?: string;
  update_time?: string;
  updateTime?: string;
  state?: Record<string, unknown>;
};

type ListRunsResponse = {
  runs?: ApiRun[];
  next_page_token?: string;
  nextPageToken?: string;
};

function env(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.length > 0 ? v : fallback;
}

function listRunsUrl(
  base: string,
  org: string,
  workspace: string,
  automation: string,
  pageToken?: string
): string {
  const path = `/api/v1/organizations/${encodeURIComponent(org)}/workspaces/${encodeURIComponent(workspace)}/automations/${encodeURIComponent(automation)}/runs`;
  const u = new URL(path, base.endsWith("/") ? base : `${base}/`);
  u.searchParams.set("page_size", "100");
  if (pageToken) u.searchParams.set("page_token", pageToken);
  return u.toString();
}

function getStr(run: ApiRun, snake: keyof ApiRun, camel: keyof ApiRun): string | undefined {
  const a = run[snake];
  if (typeof a === "string") return a;
  const b = run[camel];
  if (typeof b === "string") return b;
  return undefined;
}

function deriveStatus(state: unknown): string {
  if (!state || typeof state !== "object") return "unknown";
  const s = state as Record<string, unknown>;
  if (s.pending != null) return "pending";
  if (s.executing != null) return "executing";
  if (s.awaiting_guidance != null || s.awaitingGuidance != null)
    return "awaiting_guidance";
  if (s.completed != null) return "completed";
  if (s.failed != null) return "failed";
  return "unknown";
}

function runIdFromName(name: string | undefined): string {
  if (!name) return "";
  const parts = name.split("/");
  const idx = parts.lastIndexOf("runs");
  if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
  return parts[parts.length - 1] ?? "";
}

function toRow(run: ApiRun): AutomationRunRow {
  const status = deriveStatus(run.state);
  const updateTime = getStr(run, "update_time", "updateTime");
  const terminal = status === "completed" || status === "failed";
  return {
    runId: runIdFromName(run.name),
    status,
    finishedAt: terminal && updateTime ? updateTime : null,
  };
}

/**
 * Fetches all pages of runs for the configured automation.
 * @throws If KOGNITOS_API_KEY is missing or the API returns a non-OK response.
 */
export async function listAllAutomationRuns(): Promise<AutomationRunRow[]> {
  const apiKey = process.env.KOGNITOS_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing KOGNITOS_API_KEY. Set it in .env.local (local) or Vercel project settings."
    );
  }

  const base = env("KOGNITOS_API_BASE_URL", DEFAULT_API_BASE).replace(/\/$/, "");
  const org = env("KOGNITOS_ORGANIZATION_ID", DEFAULT_ORGANIZATION_ID);
  const workspace = env("KOGNITOS_WORKSPACE_ID", DEFAULT_WORKSPACE_ID);
  const automation = env("KOGNITOS_AUTOMATION_ID", DEFAULT_AUTOMATION_ID);

  const collected: AutomationRunRow[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = listRunsUrl(base, org, workspace, automation, pageToken);
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(
        `Kognitos API ${res.status}: ${body.slice(0, 500) || res.statusText}`
      );
    }

    const data = (await res.json()) as ListRunsResponse;
    const runs = data.runs ?? [];
    for (const run of runs) {
      collected.push(toRow(run));
    }

    const next =
      typeof data.next_page_token === "string"
        ? data.next_page_token
        : typeof data.nextPageToken === "string"
          ? data.nextPageToken
          : undefined;

    if (!next) break;
    pageToken = next;
  }

  return collected;
}
