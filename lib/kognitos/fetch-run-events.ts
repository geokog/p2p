/**
 * Server-only: paginated run events from Kognitos REST API.
 */

import { getKognitosHttpConfig } from "./kognitos-config";

const MAX_PAGES = 100;

type ListEventsResponse = {
  run_events?: unknown[];
  runEvents?: unknown[];
  next_page_token?: string;
  nextPageToken?: string;
};

export type KognitosRunEventRow = {
  id: string;
  occurredAt: string;
  eventType: string | null;
  description: string | null;
  payload: Record<string, unknown>;
};

function runEventsUrl(
  base: string,
  org: string,
  workspace: string,
  automation: string,
  runId: string,
  pageToken?: string
): string {
  const path = `/api/v1/organizations/${encodeURIComponent(org)}/workspaces/${encodeURIComponent(workspace)}/automations/${encodeURIComponent(automation)}/runs/${encodeURIComponent(runId)}/events`;
  const u = new URL(path, base.endsWith("/") ? base : `${base}/`);
  u.searchParams.set("page_size", "100");
  if (pageToken) u.searchParams.set("page_token", pageToken);
  return u.toString();
}

function getStr(o: Record<string, unknown>, snake: string, camel: string): string | undefined {
  const a = o[snake];
  if (typeof a === "string") return a;
  const b = o[camel];
  if (typeof b === "string") return b;
  return undefined;
}

function normalizeEvent(
  ev: unknown,
  runId: string,
  index: number
): KognitosRunEventRow | null {
  if (!ev || typeof ev !== "object") return null;
  const o = ev as Record<string, unknown>;
  const apiId =
    typeof o.id === "string"
      ? o.id
      : typeof o.name === "string"
        ? o.name
        : String(index);
  const id = `${runId}_${apiId}`;
  const occurredAt =
    (typeof o.timestamp === "string" ? o.timestamp : undefined) ??
    getStr(o, "create_time", "createTime") ??
    getStr(o, "occurred_at", "occurredAt") ??
    new Date().toISOString();
  const eventType =
    getStr(o, "event_type", "eventType") ??
    (typeof o.type === "string" ? o.type : null);
  const description =
    getStr(o, "description", "description") ??
    (typeof o.message === "string" ? o.message : null);
  return {
    id,
    occurredAt,
    eventType,
    description,
    payload: o,
  };
}

/**
 * Fetches all event pages for one run.
 */
export async function fetchAllRunEventsForRun(
  runId: string
): Promise<KognitosRunEventRow[]> {
  const { base, org, workspace, automation, apiKey } = getKognitosHttpConfig();
  if (!apiKey) {
    throw new Error(
      "Missing KOGNITOS_API_KEY. Set it in .env.local (local) or Vercel project settings."
    );
  }

  const collected: KognitosRunEventRow[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = runEventsUrl(base, org, workspace, automation, runId, pageToken);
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
        `Kognitos run events ${res.status}: ${body.slice(0, 500) || res.statusText}`
      );
    }

    const data = (await res.json()) as ListEventsResponse;
    const events = data.run_events ?? data.runEvents ?? [];
    let i = 0;
    for (const ev of events) {
      const row = normalizeEvent(ev, runId, collected.length + i);
      if (row) collected.push(row);
      i++;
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
