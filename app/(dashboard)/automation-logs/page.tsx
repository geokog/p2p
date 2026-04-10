"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { listRecentAutomationRunEvents } from "@/lib/api";
import type { AutomationRunLogRecord } from "@/lib/types";

const PAGE_SIZE = 100;

export default function AutomationLogsPage() {
  const [rows, setRows] = useState<AutomationRunLogRecord[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);
  const [runIdFilter, setRunIdFilter] = useState("");
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    const data = await listRecentAutomationRunEvents(2000);
    setRows(data);
  }, []);

  useEffect(() => {
    setLoadState("loading");
    setError(null);
    load()
      .then(() => setLoadState("ready"))
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Failed to load logs.");
        setLoadState("error");
      });
  }, [load]);

  const filtered = useMemo(() => {
    const q = runIdFilter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.run_id.toLowerCase().includes(q));
  }, [rows, runIdFilter]);

  const [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
  }, [runIdFilter, rows.length]);

  const pageRows = useMemo(() => {
    const start = page * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      await fetch("/api/kognitos/sync", { method: "POST" });
      await load();
    } finally {
      setSyncing(false);
    }
  }, [load]);

  if (loadState === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Loading automation logs…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-foreground">
          Automation execution logs
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Rows from <code className="rounded bg-muted px-1">automation_run_events</code>{" "}
          in Supabase (synced from Kognitos for recent runs).
        </p>
      </div>

      {error ? (
        <div
          className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-[200px] flex-1 space-y-1.5">
          <Label htmlFor="run-filter" className="text-xs">
            Filter by run id
          </Label>
          <Input
            id="run-filter"
            placeholder="Substring match…"
            value={runIdFilter}
            onChange={(e) => setRunIdFilter(e.target.value)}
            className="max-w-md"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={syncing}
          onClick={() => void runSync()}
        >
          {syncing ? "Syncing…" : "Refresh from Kognitos"}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing {filtered.length} event{filtered.length === 1 ? "" : "s"}
        {runIdFilter.trim() ? " (filtered)" : ""} · newest first
      </p>

      <div className="rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[140px] text-xs uppercase">
                Occurred
              </TableHead>
              <TableHead className="text-xs uppercase">Run</TableHead>
              <TableHead className="text-xs uppercase">Type</TableHead>
              <TableHead className="text-xs uppercase">Description</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  No log rows. Run a sync from the dashboard and ensure
                  migrations are applied.
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap font-mono text-xs">
                    {new Date(r.occurred_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="max-w-[160px] truncate font-mono text-xs">
                    {r.run_id}
                  </TableCell>
                  <TableCell className="max-w-[120px] truncate text-sm">
                    {r.event_type ?? "—"}
                  </TableCell>
                  <TableCell className="max-w-[480px] truncate text-sm text-muted-foreground">
                    {r.description ?? "—"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {filtered.length > PAGE_SIZE ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
