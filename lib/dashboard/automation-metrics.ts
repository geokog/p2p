import type { AutomationRunLogRecord, AutomationRunRecord } from "@/lib/types";

export type AutomationRunStatusFilter =
  | ""
  | "pending"
  | "executing"
  | "awaiting_guidance"
  | "completed"
  | "failed"
  | "unknown";

export function filterAutomationRunsByStatus(
  runs: AutomationRunRecord[],
  status: AutomationRunStatusFilter,
): AutomationRunRecord[] {
  if (!status) return runs;
  return runs.filter((r) => r.status === status);
}

export function automationRunsByStatus(
  runs: AutomationRunRecord[],
): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of runs) {
    m.set(r.status, (m.get(r.status) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function monthlyAutomationLogCounts(
  events: AutomationRunLogRecord[],
  year: number,
): { month: string; count: number }[] {
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    month: new Date(year, i, 1).toLocaleString("en-US", { month: "short" }),
    count: 0,
  }));
  for (const e of events) {
    const t = Date.parse(e.occurred_at);
    if (Number.isNaN(t)) continue;
    const d = new Date(t);
    if (d.getFullYear() !== year) continue;
    buckets[d.getMonth()].count += 1;
  }
  return buckets;
}

export function inferYearFromAutomationData(
  runs: AutomationRunRecord[],
  events: AutomationRunLogRecord[],
): number {
  let y = new Date().getFullYear();
  for (const r of runs) {
    const ts = r.update_time ?? r.create_time ?? r.finished_at;
    if (ts) {
      const yy = new Date(ts).getFullYear();
      if (yy > y) y = yy;
    }
  }
  for (const e of events) {
    const yy = new Date(e.occurred_at).getFullYear();
    if (!Number.isNaN(yy) && yy > y) y = yy;
  }
  return y;
}
