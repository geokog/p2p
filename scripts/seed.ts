/**
 * Seed script: pushes all seed data into Supabase.
 *
 * Usage:
 *   npx tsx scripts/seed.ts
 *
 * Loads `.env.local` when present (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 * Uses service role key to bypass RLS.
 */

import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

function loadEnvLocal() {
  const p = resolve(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  const text = readFileSync(p, "utf8");
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) process.env[key] = val;
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!url || !serviceKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

async function upsert(table: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const { error } = await sb.from(table).upsert(rows, { onConflict: "id" });
  if (error) {
    console.error(`  ERROR seeding ${table}:`, error.message);
  } else {
    console.log(`  ✓ ${table}: ${rows.length} rows`);
  }
}

async function main() {
  console.log("Seeding Supabase...\n");

  const {
    organizations,
    users,
    rules,
    requests,
    documents,
    comments,
    auditEvents,
    notifications,
  } = await import("../lib/seed-data");

  await upsert("organizations", organizations);
  await upsert("users", users);
  await upsert("rules", rules);
  await upsert("requests", requests);
  await upsert("documents", documents);
  await upsert("comments", comments);
  await upsert("audit_events", auditEvents);
  await upsert("notifications", notifications);

  console.log("\nDone!");
}

main().catch(console.error);
