/**
 * Server-only: lists runs for one automation from the Kognitos REST API.
 * @see https://docs.kognitos.com/guides/api-reference/runs
 */

import { getKognitosHttpConfig } from "./kognitos-config";

export type AutomationRunRow = {
  runId: string;
  status: string;
  /** ISO 8601 when the run reached a terminal state (completed/failed), else null */
  finishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

const MAX_PAGES = 50;

export type KognitosApiRun = {
  name?: string;
  create_time?: string;
  createTime?: string;
  update_time?: string;
  updateTime?: string;
  state?: Record<string, unknown>;
};

type ListRunsResponse = {
  runs?: KognitosApiRun[];
  next_page_token?: string;
  nextPageToken?: string;
};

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

function getStr(
  run: KognitosApiRun,
  snake: keyof KognitosApiRun,
  camel: keyof KognitosApiRun
): string | undefined {
  const a = run[snake];
  if (typeof a === "string") return a;
  const b = run[camel];
  if (typeof b === "string") return b;
  return undefined;
}

export function deriveRunStatus(state: unknown): string {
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

export function runIdFromResourceName(name: string | undefined): string {
  if (!name) return "";
  const parts = name.split("/");
  const idx = parts.lastIndexOf("runs");
  if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
  return parts[parts.length - 1] ?? "";
}

function toRow(run: KognitosApiRun): AutomationRunRow {
  const status = deriveRunStatus(run.state);
  const createTime = getStr(run, "create_time", "createTime") ?? null;
  const updateTime = getStr(run, "update_time", "updateTime") ?? null;
  const terminal = status === "completed" || status === "failed";
  return {
    runId: runIdFromResourceName(run.name),
    status,
    finishedAt: terminal && updateTime ? updateTime : null,
    createdAt: createTime,
    updatedAt: updateTime,
  };
}

/**
 * Raw runs from the Kognitos API (all pages).
 * @throws If KOGNITOS_API_KEY is missing or the API returns a non-OK response.
 */
export async function fetchAllAutomationApiRuns(): Promise<KognitosApiRun[]> {
  const { base, org, workspace, automation, apiKey } = getKognitosHttpConfig();
  if (!apiKey) {
    throw new Error(
      "Missing KOGNITOS_API_KEY. Set it in .env.local (local) or Vercel project settings."
    );
  }

  const collected: KognitosApiRun[] = [];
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
      collected.push(run);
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

/**
 * Fetches all pages of runs for the configured automation.
 * @throws If KOGNITOS_API_KEY is missing or the API returns a non-OK response.
 */
export async function listAllAutomationRuns(): Promise<AutomationRunRow[]> {
  const raw = await fetchAllAutomationApiRuns();
  return raw.map(toRow);
}
