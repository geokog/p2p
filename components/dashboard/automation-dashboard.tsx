"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  getStoredAutomationLogCount,
  listAutomationRuns,
  listRecentAutomationRunEvents,
} from "@/lib/api";
import type { AutomationRunLogRecord, AutomationRunRecord } from "@/lib/types";
import { buildKognitosDashboardSnapshot } from "@/lib/kognitos/automation-run-metrics";
import type { AutomationRunRow } from "@/lib/kognitos/list-automation-runs";
import {
  automationRunsByStatus,
  filterAutomationRunsByStatus,
  inferYearFromAutomationData,
  monthlyAutomationLogCounts,
  type AutomationRunStatusFilter,
} from "@/lib/dashboard/automation-metrics";

const SYNC_POLL_MS = 45_000;

const STATUS_FILTERS: { value: AutomationRunStatusFilter; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "executing", label: "Executing" },
  { value: "awaiting_guidance", label: "Awaiting guidance" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "unknown", label: "Unknown" },
];

function dbRunToMetricRow(r: AutomationRunRecord): AutomationRunRow {
  return {
    runId: r.id,
    status: r.status,
    finishedAt: r.finished_at,
    createdAt: r.create_time,
    updatedAt: r.update_time,
  };
}

function KpiHeaderStat({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend: { pct: number; positive: boolean } | null;
}) {
  return (
    <div className="min-w-0 flex-1 px-4 py-3 first:pl-6 last:pr-6">
      <p className="text-[11px] font-medium uppercase tracking-wide text-sky-200/90">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
        {value}
      </p>
      {trend ? (
        <p
          className={`mt-0.5 text-xs font-medium tabular-nums ${
            trend.positive ? "text-emerald-400" : "text-red-400"
          }`}
        >
          {trend.positive ? "▲" : "▼"} {trend.pct.toFixed(2)} %
        </p>
      ) : (
        <p className="mt-0.5 text-xs text-sky-200/60">—</p>
      )}
    </div>
  );
}

export function AutomationDashboard() {
  const [runs, setRuns] = useState<AutomationRunRecord[]>([]);
  const [eventsSample, setEventsSample] = useState<AutomationRunLogRecord[]>(
    [],
  );
  const [logCount, setLogCount] = useState<number>(0);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<{
    runsUpserted: number;
    eventsUpserted: number;
  } | null>(null);
  const [dataFreshAt, setDataFreshAt] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] =
    useState<AutomationRunStatusFilter>("");

  const loadFromSupabase = useCallback(async () => {
    const [r, logs, count] = await Promise.all([
      listAutomationRuns(),
      listRecentAutomationRunEvents(4000),
      getStoredAutomationLogCount(),
    ]);
    setRuns(r);
    setEventsSample(logs);
    setLogCount(count);
    setDataFreshAt(new Date().toISOString());
  }, []);

  const runSync = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch("/api/kognitos/sync", { method: "POST" });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        runsUpserted?: number;
        eventsUpserted?: number;
      };
      if (!res.ok || !body.ok) {
        throw new Error(body.error ?? "Sync failed");
      }
      setLastSync({
        runsUpserted: body.runsUpserted ?? 0,
        eventsUpserted: body.eventsUpserted ?? 0,
      });
      await loadFromSupabase();
    } catch (e) {
      setSyncError(
        e instanceof Error ? e.message : "Could not sync from Kognitos.",
      );
    } finally {
      setSyncing(false);
    }
  }, [loadFromSupabase]);

  useEffect(() => {
    setLoadState("loading");
    setFetchError(null);
    loadFromSupabase()
      .then(() => setLoadState("ready"))
      .catch((err: unknown) => {
        const message =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "message" in err
              ? String((err as { message: unknown }).message)
              : "Failed to load automation data from Supabase.";
        setFetchError(message);
        setLoadState("error");
      });
  }, [loadFromSupabase]);

  useEffect(() => {
    void runSync();
    const interval = setInterval(() => {
      void runSync();
    }, SYNC_POLL_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") void runSync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [runSync]);

  const filteredRuns = useMemo(
    () => filterAutomationRunsByStatus(runs, statusFilter),
    [runs, statusFilter],
  );

  const metricRows = useMemo(
    () => filteredRuns.map(dbRunToMetricRow),
    [filteredRuns],
  );

  const snapshot = useMemo(
    () => buildKognitosDashboardSnapshot(metricRows),
    [metricRows],
  );

  const displayYear = useMemo(
    () =>
      Math.max(
        snapshot.year,
        inferYearFromAutomationData(filteredRuns, eventsSample),
      ),
    [snapshot.year, filteredRuns, eventsSample],
  );

  const monthlyRuns = useMemo(
    () => snapshot.monthlyRuns.map((m) => ({ ...m })),
    [snapshot.monthlyRuns],
  );

  const monthlyLogs = useMemo(
    () => monthlyAutomationLogCounts(eventsSample, snapshot.year),
    [eventsSample, snapshot.year],
  );

  const monthlyCombined = useMemo(
    () =>
      monthlyRuns.map((m, i) => ({
        month: m.month,
        runs: m.count,
        logs: monthlyLogs[i]?.count ?? 0,
      })),
    [monthlyRuns, monthlyLogs],
  );

  const byStatus = useMemo(
    () => automationRunsByStatus(filteredRuns),
    [filteredRuns],
  );

  const volumeTrend = useMemo(
    () => ({
      pct: snapshot.trendPct,
      positive: snapshot.trendPositive,
    }),
    [snapshot],
  );

  if (loadState === "loading") {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 bg-white text-slate-600">
        <p className="text-sm font-medium">Loading automation dashboard…</p>
        <p className="text-muted-foreground max-w-md text-center text-xs">
          Reading mirrored runs and logs from Supabase.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col bg-white text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-500">View Dashboards</span>
          <span className="text-slate-300">/</span>
          <span className="font-semibold text-slate-900">Automation</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={syncing}
            onClick={() => void runSync()}
          >
            {syncing ? "Syncing…" : "Sync now"}
          </Button>
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700">
            {displayYear}
          </span>
        </div>
      </div>

      {loadState === "error" && fetchError ? (
        <div
          className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          <p className="font-medium">Could not load automation tables</p>
          <p className="mt-1 font-mono text-xs opacity-90">{fetchError}</p>
          <p className="text-muted-foreground mt-2 text-xs text-red-800/80">
            Apply{" "}
            <code className="rounded bg-red-100 px-1">
              supabase/migrations/00000000000004_automation_runs.sql
            </code>{" "}
            (or the bundled SQL), set{" "}
            <code className="rounded bg-red-100 px-1">
              SUPABASE_SERVICE_ROLE_KEY
            </code>{" "}
            for API sync, and confirm Supabase URL and anon key for reads.
          </p>
        </div>
      ) : null}

      {syncError ? (
        <div
          className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950"
          role="status"
        >
          <span className="font-medium">Kognitos sync issue:</span>{" "}
          <span className="font-mono opacity-90">{syncError}</span>
        </div>
      ) : null}

      <div className="border-b border-sky-900/30 bg-[#1a3a5c] px-4 py-1.5 text-center text-[10px] text-sky-200/90">
        Data source: Supabase tables{" "}
        <code className="rounded bg-sky-950/50 px-1">automation_runs</code> /{" "}
        <code className="rounded bg-sky-950/50 px-1">automation_run_events</code>
        , refreshed from Kognitos every {SYNC_POLL_MS / 1000}s
        {lastSync
          ? ` · last sync upserted ${lastSync.runsUpserted} runs, ${lastSync.eventsUpserted} log lines`
          : ""}
      </div>

      <div className="flex flex-col justify-between gap-3 bg-[#1a3a5c] px-0 py-1 sm:flex-row sm:items-stretch">
        <div className="grid flex-1 grid-cols-2 divide-x divide-sky-800/80 sm:grid-cols-3 lg:grid-cols-5">
          <KpiHeaderStat
            label="Total runs"
            value={snapshot.totalRuns.toLocaleString()}
            trend={volumeTrend}
          />
          <KpiHeaderStat
            label="Completed"
            value={snapshot.completedRuns.toLocaleString()}
            trend={null}
          />
          <KpiHeaderStat
            label="Failed"
            value={snapshot.failedRuns.toLocaleString()}
            trend={null}
          />
          <KpiHeaderStat
            label="In progress"
            value={snapshot.inFlightRuns.toLocaleString()}
            trend={null}
          />
          <KpiHeaderStat
            label="Log lines stored"
            value={logCount.toLocaleString()}
            trend={null}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 border-b border-slate-200 bg-slate-50/80 p-4 lg:w-56 lg:border-b-0 lg:border-r">
          <p className="text-xs font-medium text-slate-500">
            Filter mirrored runs
          </p>
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-600">Run status</Label>
              <Select
                value={statusFilter || "all"}
                onValueChange={(v) =>
                  setStatusFilter(
                    v === "all" ? "" : (v as AutomationRunStatusFilter),
                  )
                }
              >
                <SelectTrigger className="h-9 bg-white text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTERS.map((s) => (
                    <SelectItem
                      key={s.value || "all"}
                      value={s.value || "all"}
                    >
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Link
              href="/automation-logs"
              className="inline-block text-xs font-medium text-sky-700 hover:underline"
            >
              Open execution logs →
            </Link>
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-4 bg-slate-100/60 p-4">
          {loadState === "ready" && runs.length === 0 && !fetchError ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-medium">No automation runs in Supabase yet</p>
              <p className="text-muted-foreground mt-1 text-xs">
                After migrations and env keys are set, use{" "}
                <strong>Sync now</strong> (or wait for auto-sync). Kognitos
                credentials must include <code className="rounded bg-amber-100 px-1">KOGNITOS_API_KEY</code>.
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Runs and stored log volume by month
              </h3>
              <p className="text-[11px] text-slate-500">
                {snapshot.year} — runs and log lines synced for the most recent runs
              </p>
              <div className="mt-3 h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthlyCombined}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                      allowDecimals={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                      allowDecimals={false}
                    />
                    <Tooltip />
                    <Legend />
                    <Bar
                      yAxisId="left"
                      dataKey="runs"
                      name="Runs"
                      fill="#3b82f6"
                      radius={[2, 2, 0, 0]}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="logs"
                      name="Log lines (sample)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ r: 3, fill: "#f59e0b" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Runs by status
              </h3>
              <div className="mt-3 h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byStatus}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10 }}
                      stroke="#64748b"
                    />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                    <Tooltip />
                    <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">
                Mirrored runs
              </h3>
              <span className="text-xs text-slate-500">
                Supabase read:{" "}
                {dataFreshAt
                  ? new Date(dataFreshAt).toLocaleString()
                  : "—"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Run ID
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Status
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Created
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Updated
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Synced
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRuns.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-sm text-slate-500"
                      >
                        No runs for this filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRuns.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-xs">{r.id}</TableCell>
                        <TableCell className="text-sm">{r.status}</TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {r.create_time
                            ? new Date(r.create_time).toLocaleString()
                            : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {r.update_time
                            ? new Date(r.update_time).toLocaleString()
                            : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {new Date(r.synced_at).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
