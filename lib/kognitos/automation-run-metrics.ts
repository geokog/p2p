import type { AutomationRunRow } from "@/lib/kognitos/list-automation-runs";

export type KognitosDashboardSnapshot = {
  totalRuns: number;
  completedRuns: number;
  failedRuns: number;
  inFlightRuns: number;
  monthlyRuns: { month: string; count: number }[];
  year: number;
  trendPct: number;
  trendPositive: boolean;
  fetchedAt: string;
};

function parseIso(s: string | null | undefined): Date | null {
  if (!s) return null;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  return new Date(t);
}

function activityTs(r: AutomationRunRow): number {
  return (
    parseIso(r.updatedAt)?.getTime() ??
    parseIso(r.createdAt)?.getTime() ??
    0
  );
}

export function inferYearFromKognitosRuns(rows: AutomationRunRow[]): number {
  let y = new Date().getFullYear();
  for (const r of rows) {
    const d = parseIso(r.updatedAt) ?? parseIso(r.createdAt);
    if (d && d.getFullYear() > y) y = d.getFullYear();
  }
  return y;
}

export function monthlyAutomationRunsForYear(
  rows: AutomationRunRow[],
  year: number,
): { month: string; count: number }[] {
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    month: new Date(year, i, 1).toLocaleString("en-US", { month: "short" }),
    count: 0,
  }));
  for (const r of rows) {
    const d = parseIso(r.updatedAt) ?? parseIso(r.createdAt);
    if (!d || d.getFullYear() !== year) continue;
    buckets[d.getMonth()].count += 1;
  }
  return buckets;
}

/** Compare run volume in first vs second half of the timeline (by activity time). */
export function computeAutomationRunVolumeTrend(rows: AutomationRunRow[]): {
  pct: number;
  positive: boolean;
} {
  if (rows.length < 2) return { pct: 0, positive: true };
  const sorted = [...rows].sort((a, b) => activityTs(a) - activityTs(b));
  const mid = Math.floor(sorted.length / 2);
  const early = sorted.slice(0, mid).length;
  const late = sorted.slice(mid).length;
  if (early === 0) return { pct: 0, positive: true };
  const p = ((late - early) / early) * 100;
  return { pct: Math.abs(p), positive: p >= 0 };
}

export function buildKognitosDashboardSnapshot(
  rows: AutomationRunRow[],
): KognitosDashboardSnapshot {
  const completedRuns = rows.filter((r) => r.status === "completed").length;
  const failedRuns = rows.filter((r) => r.status === "failed").length;
  const inFlightRuns = rows.filter(
    (r) => r.status !== "completed" && r.status !== "failed",
  ).length;
  const year = inferYearFromKognitosRuns(rows);
  const monthlyRuns = monthlyAutomationRunsForYear(rows, year);
  const { pct, positive } = computeAutomationRunVolumeTrend(rows);
  return {
    totalRuns: rows.length,
    completedRuns,
    failedRuns,
    inFlightRuns,
    monthlyRuns,
    year,
    trendPct: pct,
    trendPositive: positive,
    fetchedAt: new Date().toISOString(),
  };
}
