"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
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
import { DOMAIN } from "@/lib/domain.config";
import { listRequests, listUsers } from "@/lib/api";
import type { Request, RequestStatus, User } from "@/lib/types";
import {
  activityDate,
  computeKpiTrends,
  filterRequests,
  fmtCompactValue,
  inferDashboardYear,
  monthlySpendAndCount,
  spendByCategory,
  spendByPriorityDiversity,
  spendByRequester,
  spendByStatus,
  uniqueCategories,
  type ProfileFilters,
} from "@/lib/dashboard/category-profile";

const STATUSES: RequestStatus[] = [
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "closed",
];

const PRIORITIES = ["urgent", "standard"] as const;

function dateRangeLabel(reqs: Request[], year: number): string {
  if (reqs.length === 0) return `Jan, ${year} to Dec, ${year}`;
  const dates = reqs
    .map(activityDate)
    .filter((d) => d.getFullYear() === year);
  if (dates.length === 0) return `Jan, ${year} to Dec, ${year}`;
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  const a = sorted[0];
  const b = sorted[sorted.length - 1];
  const left = `${a.toLocaleString("en-US", { month: "short" })}, ${a.getFullYear()}`;
  const right = `${b.toLocaleString("en-US", { month: "short" })}, ${b.getFullYear()}`;
  return `${left} to ${right}`;
}

function KpiHeaderStat({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend: { pct: number; positive: boolean };
}) {
  return (
    <div className="min-w-0 flex-1 px-4 py-3 first:pl-6 last:pr-6">
      <p className="text-[11px] font-medium uppercase tracking-wide text-sky-200/90">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
        {value}
      </p>
      <p
        className={`mt-0.5 text-xs font-medium tabular-nums ${
          trend.positive ? "text-emerald-400" : "text-red-400"
        }`}
      >
        {trend.positive ? "▲" : "▼"} {trend.pct.toFixed(2)} %
      </p>
    </div>
  );
}

const currencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function CategoryProfileDashboard() {
  const [rawRequests, setRawRequests] = useState<Request[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [filters, setFilters] = useState<ProfileFilters>({
    category: "",
    priority: "",
    status: "",
  });

  useEffect(() => {
    Promise.all([listRequests(), listUsers()]).then(([reqs, u]) => {
      setRawRequests(reqs);
      setUsers(u);
    });
  }, []);

  const userName = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of users) m.set(u.id, u.full_name);
    return (id: string) => m.get(id) ?? id;
  }, [users]);

  const year = useMemo(
    () => inferDashboardYear(rawRequests),
    [rawRequests],
  );

  const filtered = useMemo(
    () => filterRequests(rawRequests, filters),
    [rawRequests, filters],
  );

  const categories = useMemo(
    () => uniqueCategories(rawRequests),
    [rawRequests],
  );

  const totalSpend = useMemo(
    () => filtered.reduce((s, r) => s + r.estimated_value, 0),
    [filtered],
  );

  const invoiceCount = filtered.length;
  const pipelineCount = filtered.filter((r) => r.status !== "draft").length;
  const supplierCount = new Set(filtered.map((r) => r.requester_id)).size;

  const trends = useMemo(() => computeKpiTrends(filtered), [filtered]);

  const monthly = useMemo(
    () => monthlySpendAndCount(filtered, year),
    [filtered, year],
  );

  const byCategory = useMemo(() => spendByCategory(filtered), [filtered]);
  const byRequester = useMemo(
    () => spendByRequester(filtered, userName),
    [filtered, userName],
  );
  const byStatus = useMemo(() => spendByStatus(filtered), [filtered]);
  const diversity = useMemo(
    () => spendByPriorityDiversity(filtered),
    [filtered],
  );

  const donutData =
    diversity.length > 0
      ? diversity
      : [{ name: "No spend", value: 1, fill: "#94a3b8" }];

  const totalDiversity = diversity.reduce((s, x) => s + x.value, 0);
  const pct = (v: number) =>
    totalDiversity > 0 ? Math.round((v / totalDiversity) * 100) : 0;

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col bg-white text-slate-900">
      {/* Breadcrumb + faux menu */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-500">View Dashboards</span>
          <span className="text-slate-300">/</span>
          <span className="font-semibold text-slate-900">Category Profile</span>
        </div>
        <div className="hidden items-center gap-4 sm:flex">
          <span className="hover:text-slate-900">File</span>
          <span className="hover:text-slate-900">Edit</span>
          <span className="hover:text-slate-900">Tools</span>
          <span className="hover:text-slate-900">Display</span>
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700">
            Dec, {year}
          </span>
        </div>
      </div>

      {/* KPI header */}
      <div className="flex flex-col justify-between gap-3 bg-[#1a3a5c] px-0 py-1 sm:flex-row sm:items-stretch">
        <div className="grid flex-1 grid-cols-2 divide-x divide-sky-800/80 sm:grid-cols-4">
          <KpiHeaderStat
            label="Total spend (est.)"
            value={fmtCompactValue(totalSpend)}
            trend={trends.spend}
          />
          <KpiHeaderStat
            label={DOMAIN.entity.plural}
            value={fmtCompactValue(invoiceCount)}
            trend={trends.volume}
          />
          <KpiHeaderStat
            label="In pipeline"
            value={fmtCompactValue(pipelineCount)}
            trend={trends.pipeline}
          />
          <KpiHeaderStat
            label="Requesters"
            value={supplierCount.toLocaleString()}
            trend={trends.suppliers}
          />
        </div>
        <div className="flex items-center px-6 py-2 text-right text-[11px] text-sky-200/80 sm:max-w-[140px] sm:border-l sm:border-sky-800/80">
          Displayed in USD
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Filters */}
        <aside className="w-full shrink-0 border-b border-slate-200 bg-slate-50/80 p-4 lg:w-56 lg:border-b-0 lg:border-r">
          <p className="text-xs font-medium text-slate-500">
            {dateRangeLabel(filtered, year)}
          </p>
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-600">
                Purchasing category
              </Label>
              <Select
                value={filters.category || "all"}
                onValueChange={(v) =>
                  setFilters((f) => ({
                    ...f,
                    category: v === "all" ? "" : v,
                  }))
                }
              >
                <SelectTrigger className="h-9 bg-white text-xs">
                  <SelectValue placeholder="<All>" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">&lt;All&gt;</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-600">Priority</Label>
              <Select
                value={filters.priority || "all"}
                onValueChange={(v) =>
                  setFilters((f) => ({
                    ...f,
                    priority: v === "all" ? "" : v,
                  }))
                }
              >
                <SelectTrigger className="h-9 bg-white text-xs">
                  <SelectValue placeholder="<All>" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">&lt;All&gt;</SelectItem>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-600">Status</Label>
              <Select
                value={filters.status || "all"}
                onValueChange={(v) =>
                  setFilters((f) => ({
                    ...f,
                    status: v === "all" ? "" : v,
                  }))
                }
              >
                <SelectTrigger className="h-9 bg-white text-xs">
                  <SelectValue placeholder="<All>" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">&lt;All&gt;</SelectItem>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s.replace(/_/g, " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-4 bg-slate-100/60 p-4">
          <div className="grid gap-4 xl:grid-cols-2">
            {/* Combo chart */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Spend and {DOMAIN.entity.plural.toLowerCase()} count trend
              </h3>
              <p className="text-[11px] text-slate-500">{year} by month</p>
              <div className="mt-3 h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthly}>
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
                      tickFormatter={(v) =>
                        v >= 1e6
                          ? `${(v / 1e6).toFixed(1)}m`
                          : v >= 1000
                            ? `${(v / 1000).toFixed(0)}k`
                            : `${v}`
                      }
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                      allowDecimals={false}
                    />
                    <Tooltip
                      formatter={(value, name) => {
                        const n = typeof value === "number" ? value : 0;
                        return name === "Spend"
                          ? currencyFmt.format(n)
                          : (value ?? "");
                      }}
                    />
                    <Legend />
                    <Bar
                      yAxisId="left"
                      dataKey="spend"
                      name="Spend"
                      fill="#3b82f6"
                      radius={[2, 2, 0, 0]}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="count"
                      name="Count"
                      stroke="#a855f7"
                      strokeWidth={2}
                      dot={{ r: 3, fill: "#a855f7" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category horizontal */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Spend by purchasing category
              </h3>
              <div className="mt-3 h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byCategory}
                    layout="vertical"
                    margin={{ left: 8, right: 16 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                      tickFormatter={(v) =>
                        v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`
                      }
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={100}
                      tick={{ fontSize: 10 }}
                      stroke="#64748b"
                    />
                    <Tooltip
                      formatter={(v) =>
                        currencyFmt.format(typeof v === "number" ? v : 0)
                      }
                    />
                    <Bar dataKey="spend" radius={[0, 4, 4, 0]} barSize={18}>
                      {byCategory.map((_, i) => (
                        <Cell
                          key={i}
                          fill={
                            ["#ea580c", "#c2410c", "#9a3412", "#7c2d12"][
                              i % 4
                            ]
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Requester spend */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Spend by requester
              </h3>
              <div className="mt-3 h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byRequester}
                    layout="vertical"
                    margin={{ left: 8, right: 16 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11 }}
                      stroke="#64748b"
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tick={{ fontSize: 10 }}
                      stroke="#64748b"
                    />
                    <Tooltip
                      formatter={(v) =>
                        currencyFmt.format(typeof v === "number" ? v : 0)
                      }
                    />
                    <Bar
                      dataKey="spend"
                      fill="#ec4899"
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Status as “regions” */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800">
                Spend by workflow status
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
                    <Tooltip
                      formatter={(v) =>
                        currencyFmt.format(typeof v === "number" ? v : 0)
                      }
                    />
                    <Bar dataKey="spend" fill="#14b8a6" radius={[4, 4, 0, 0]}>
                      {byStatus.map((_, i) => (
                        <Cell
                          key={i}
                          fill={
                            ["#14b8a6", "#0d9488", "#0f766e", "#115e59"][
                              i % 4
                            ]
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Donut */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
              <div className="flex flex-col items-center gap-4 md:flex-row md:items-center md:justify-center">
                <h3 className="sr-only">Priority mix by spend</h3>
                <div className="h-[220px] w-full max-w-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={88}
                        paddingAngle={2}
                        dataKey="value"
                        nameKey="name"
                        label={({ name, value }) =>
                          totalDiversity > 0
                            ? `${name}: ${pct(value)}%`
                            : name
                        }
                      >
                        {donutData.map((entry, i) => (
                          <Cell key={i} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v) =>
                        currencyFmt.format(typeof v === "number" ? v : 0)
                      }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-center text-sm text-slate-600 md:text-left">
                  <p className="font-semibold text-slate-800">
                    Spend by priority
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Urgent vs standard estimated value in the current filter
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed report */}
          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">
                Detailed report
              </h3>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Requester
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      ID
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Assignee
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Category
                    </TableHead>
                    <TableHead className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Title
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Spend (est.)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-sm text-slate-500"
                      >
                        No rows for this filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="max-w-[140px] truncate text-sm">
                          {userName(r.requester_id)}
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/${DOMAIN.entitySlug}/${r.id}`}
                            className="text-sm font-medium text-sky-700 hover:underline"
                          >
                            {r.id}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[120px] truncate text-sm text-slate-600">
                          {r.assigned_to
                            ? userName(r.assigned_to)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-sm">{r.category}</TableCell>
                        <TableCell className="max-w-[200px] truncate text-sm text-slate-700">
                          {r.title}
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {currencyFmt.format(r.estimated_value)}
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
