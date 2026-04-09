import { format, parseISO } from "date-fns";
import Link from "next/link";

import { listAllAutomationRuns } from "@/lib/kognitos/list-automation-runs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

function formatStatus(status: string): string {
  return status
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatFinished(iso: string | null): string {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), "PPpp");
  } catch {
    return iso;
  }
}

export default async function AutomationRunsPage() {
  let rows: Awaited<ReturnType<typeof listAllAutomationRuns>> = [];
  let errorMessage: string | null = null;

  try {
    rows = await listAllAutomationRuns();
  } catch (e) {
    errorMessage = e instanceof Error ? e.message : "Failed to load runs.";
  }

  return (
    <div className="min-h-svh bg-muted/30 p-6 md:p-10">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Kognitos automation runs
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Runs for the configured automation (see{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              KOGNITOS_*
            </code>{" "}
            environment variables). Console:{" "}
            <Link
              href="https://app.us-1.stg.kognitos.com/organizations/WSnn3S9kmdEGSEl2NRAzC/workspaces/zLUS9C5wvG6XZQLLrYMGO/automations/tr11jt5jBCZsvPlEvPs7D/details"
              className="text-primary underline-offset-4 hover:underline"
            >
              staging automation
            </Link>
            .
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Run history</CardTitle>
            <CardDescription>
              Run id, current status, and finish time (completed or failed runs
              only).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {errorMessage ? (
              <p className="text-destructive text-sm" role="alert">
                {errorMessage}
              </p>
            ) : rows.length === 0 ? (
              <p className="text-muted-foreground text-sm">No runs found.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Run id</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Finished</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, index) => (
                    <TableRow key={`${row.runId}-${index}`}>
                      <TableCell className="font-mono text-xs">
                        {row.runId || "—"}
                      </TableCell>
                      <TableCell>{formatStatus(row.status)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatFinished(row.finishedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
