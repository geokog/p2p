import { NextResponse } from "next/server";

import { syncAutomationRunsToSupabase } from "@/lib/kognitos/sync-automation-to-supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function syncFailureMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null) {
    const o = e as Record<string, unknown>;
    const parts = [o.message, o.details, o.hint, o.code].filter(
      (x): x is string => typeof x === "string" && x.length > 0,
    );
    if (parts.length > 0) return parts.join(" · ");
    try {
      return JSON.stringify(o);
    } catch {
      /* fall through */
    }
  }
  return String(e);
}

/**
 * Pulls runs (and recent run events) from Kognitos and upserts into Supabase.
 */
export async function POST() {
  try {
    const result = await syncAutomationRunsToSupabase();
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const message = syncFailureMessage(e);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
