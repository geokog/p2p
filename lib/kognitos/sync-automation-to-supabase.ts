/**
 * Server-only: mirror Kognitos runs + recent run events into Supabase (service role).
 */

import { supabaseAdmin } from "@/lib/supabase";
import { fetchAllRunEventsForRun } from "./fetch-run-events";
import { getKognitosHttpConfig } from "./kognitos-config";
import {
  deriveRunStatus,
  fetchAllAutomationApiRuns,
  runIdFromResourceName,
  type KognitosApiRun,
} from "./list-automation-runs";

const MAX_RUNS_FOR_EVENT_SYNC = 25;
const RUN_UPSERT_CHUNK = 80;

function getTime(run: KognitosApiRun, kind: "create" | "update"): string | null {
  if (kind === "create") {
    const a = run.create_time ?? run.createTime;
    return typeof a === "string" ? a : null;
  }
  const a = run.update_time ?? run.updateTime;
  return typeof a === "string" ? a : null;
}

function toRunRow(
  run: KognitosApiRun,
  automationId: string,
  syncedAt: string
): {
  id: string;
  automation_id: string;
  resource_name: string;
  status: string;
  create_time: string | null;
  update_time: string | null;
  finished_at: string | null;
  detail: Record<string, unknown>;
  synced_at: string;
} | null {
  const id = runIdFromResourceName(run.name);
  if (!id) return null;
  const status = deriveRunStatus(run.state);
  const create_time = getTime(run, "create");
  const update_time = getTime(run, "update");
  const terminal = status === "completed" || status === "failed";
  const finished_at = terminal && update_time ? update_time : null;
  const resource_name =
    typeof run.name === "string" && run.name.length > 0 ? run.name : id;
  return {
    id,
    automation_id: automationId,
    resource_name,
    status,
    create_time,
    update_time,
    finished_at,
    detail: { ...run } as Record<string, unknown>,
    synced_at: syncedAt,
  };
}

function parseTs(s: string | null): number {
  if (!s) return 0;
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

function supabaseErr(e: {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
}): Error {
  const parts = [e.message, e.details, e.hint, e.code].filter(
    (x): x is string => typeof x === "string" && x.length > 0,
  );
  let msg = parts.join(" · ") || "Supabase request failed";
  if (/schema cache|does not exist|relation/i.test(msg)) {
    msg +=
      " — Run supabase/migrations/00000000000004_automation_runs.sql in the Supabase SQL Editor (Dashboard → SQL), then retry sync.";
  }
  return new Error(msg);
}

export async function syncAutomationRunsToSupabase(): Promise<{
  runsUpserted: number;
  eventsUpserted: number;
}> {
  if (!supabaseAdmin) {
    throw new Error(
      "Supabase admin client is not configured. Set SUPABASE_SERVICE_ROLE_KEY for sync.",
    );
  }

  const { automation } = getKognitosHttpConfig();
  const rawRuns = await fetchAllAutomationApiRuns();
  const syncedAt = new Date().toISOString();

  const rows = rawRuns
    .map((r) => toRunRow(r, automation, syncedAt))
    .filter((r): r is NonNullable<typeof r> => r !== null);

  for (let i = 0; i < rows.length; i += RUN_UPSERT_CHUNK) {
    const chunk = rows.slice(i, i + RUN_UPSERT_CHUNK);
    const { error } = await supabaseAdmin
      .from("automation_runs")
      .upsert(chunk, { onConflict: "id" });
    if (error) throw supabaseErr(error);
  }

  const sortedForEvents = [...rows].sort(
    (a, b) => parseTs(b.update_time) - parseTs(a.update_time),
  );
  const targets = sortedForEvents.slice(0, MAX_RUNS_FOR_EVENT_SYNC);

  let eventsUpserted = 0;
  for (const run of targets) {
    try {
      const events = await fetchAllRunEventsForRun(run.id);
      if (events.length === 0) continue;
      const eventRows = events.map((e) => ({
        id: e.id,
        run_id: run.id,
        occurred_at: e.occurredAt,
        event_type: e.eventType,
        description: e.description,
        payload: e.payload,
        synced_at: syncedAt,
      }));
      const { error } = await supabaseAdmin
        .from("automation_run_events")
        .upsert(eventRows, { onConflict: "id" });
      if (error) throw supabaseErr(error);
      eventsUpserted += eventRows.length;
    } catch {
      // Events API may differ by environment; runs upsert still succeed.
    }
  }

  return { runsUpserted: rows.length, eventsUpserted };
}
