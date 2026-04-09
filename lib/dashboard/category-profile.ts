/**
 * Aggregations for the Category Profile–style dashboard (workflow / request data).
 */

import type { Request, RequestStatus } from "@/lib/types";

export type ProfileFilters = {
  category: string;
  priority: string;
  status: string;
};

export function activityDate(r: Request): Date {
  const s = r.submitted_at ?? r.created_at;
  return new Date(s);
}

export function filterRequests(
  reqs: Request[],
  f: ProfileFilters,
): Request[] {
  return reqs.filter((r) => {
    if (f.category && r.category !== f.category) return false;
    if (f.priority && r.priority !== f.priority) return false;
    if (f.status && r.status !== f.status) return false;
    return true;
  });
}

export function inferDashboardYear(reqs: Request[]): number {
  if (reqs.length === 0) return new Date().getFullYear();
  let maxY = 0;
  for (const r of reqs) {
    const y = activityDate(r).getFullYear();
    if (y > maxY) maxY = y;
  }
  return maxY || new Date().getFullYear();
}

export type MonthPoint = {
  month: string;
  spend: number;
  count: number;
};

export function monthlySpendAndCount(
  reqs: Request[],
  year: number,
): MonthPoint[] {
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    month: new Date(year, i, 1).toLocaleString("en-US", { month: "short" }),
    spend: 0,
    count: 0,
  }));
  for (const r of reqs) {
    const d = activityDate(r);
    if (d.getFullYear() !== year) continue;
    const m = d.getMonth();
    buckets[m].spend += r.estimated_value;
    buckets[m].count += 1;
  }
  return buckets;
}

export type NamedSpend = { name: string; spend: number };

export function spendByCategory(reqs: Request[]): NamedSpend[] {
  const m = new Map<string, number>();
  for (const r of reqs) {
    const k = r.category || "Uncategorized";
    m.set(k, (m.get(k) ?? 0) + r.estimated_value);
  }
  return [...m.entries()]
    .map(([name, spend]) => ({ name, spend }))
    .sort((a, b) => b.spend - a.spend);
}

export function spendByRequester(
  reqs: Request[],
  userName: (id: string) => string,
): NamedSpend[] {
  const m = new Map<string, number>();
  for (const r of reqs) {
    const name = userName(r.requester_id);
    m.set(name, (m.get(name) ?? 0) + r.estimated_value);
  }
  return [...m.entries()]
    .map(([name, spend]) => ({ name, spend }))
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 12);
}

const STATUS_ORDER: RequestStatus[] = [
  "approved",
  "under_review",
  "submitted",
  "rejected",
  "draft",
  "closed",
];

export function spendByStatus(reqs: Request[]): NamedSpend[] {
  const m = new Map<string, number>();
  for (const r of reqs) {
    m.set(r.status, (m.get(r.status) ?? 0) + r.estimated_value);
  }
  return STATUS_ORDER.filter((s) => m.has(s)).map((s) => ({
    name: s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    spend: m.get(s) ?? 0,
  }));
}

export type DiversitySplit = { name: string; value: number; fill: string };

/** Spend split: urgent vs standard priority (proxy for diversity mix). */
export function spendByPriorityDiversity(reqs: Request[]): DiversitySplit[] {
  let urgent = 0;
  let standard = 0;
  for (const r of reqs) {
    if (r.priority === "urgent") urgent += r.estimated_value;
    else standard += r.estimated_value;
  }
  return [
    { name: "Urgent pipeline", value: urgent, fill: "#22c55e" },
    { name: "Standard pipeline", value: standard, fill: "#f472b6" },
  ].filter((x) => x.value > 0);
}

export function fmtCompactValue(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} m`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)} k`;
  return `${Math.round(n)}`;
}

export function pctChange(prev: number, curr: number): number {
  if (prev === 0 && curr === 0) return 0;
  if (prev === 0) return 100;
  return ((curr - prev) / prev) * 100;
}

function sumSpend(reqs: Request[]): number {
  return reqs.reduce((s, r) => s + r.estimated_value, 0);
}

function splitByTime(reqs: Request[]): [Request[], Request[]] {
  if (reqs.length < 2) return [[], reqs];
  const sorted = [...reqs].sort(
    (a, b) => activityDate(a).getTime() - activityDate(b).getTime(),
  );
  const mid = Math.floor(sorted.length / 2);
  return [sorted.slice(0, mid), sorted.slice(mid)];
}

export type KpiTrend = { pct: number; positive: boolean };

export function computeKpiTrends(reqs: Request[]): {
  spend: KpiTrend;
  volume: KpiTrend;
  pipeline: KpiTrend;
  suppliers: KpiTrend;
} {
  const [early, late] = splitByTime(reqs);
  const spendEarly = sumSpend(early);
  const spendLate = sumSpend(late);
  const volEarly = early.length;
  const volLate = late.length;
  const pipeEarly = early.filter((r) => r.status !== "draft").length;
  const pipeLate = late.filter((r) => r.status !== "draft").length;
  const supEarly = new Set(early.map((r) => r.requester_id)).size;
  const supLate = new Set(late.map((r) => r.requester_id)).size;

  const mk = (a: number, b: number): KpiTrend => {
    const p = pctChange(a, b);
    return { pct: Math.abs(p), positive: p >= 0 };
  };

  return {
    spend: mk(spendEarly, spendLate),
    volume: mk(volEarly, volLate),
    pipeline: mk(pipeEarly, pipeLate),
    suppliers: mk(supEarly, supLate),
  };
}

export function uniqueCategories(reqs: Request[]): string[] {
  return [...new Set(reqs.map((r) => r.category))].sort();
}
