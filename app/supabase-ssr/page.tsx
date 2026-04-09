import { cookies } from "next/headers";

import { createClient } from "@/utils/supabase/server";

/**
 * Minimal SSR example: same pattern as the Supabase docs, using this app’s `requests` table.
 * Visit /supabase-ssr when the schema is applied and optional seed is loaded.
 */
export default async function SupabaseSsrExamplePage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const { data: requests, error } = await supabase
    .from("requests")
    .select("id, title, status")
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="text-lg font-semibold">Supabase SSR (requests)</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        Server component using <code className="text-xs">utils/supabase/server</code>
        .
      </p>
      {error ? (
        <p className="text-destructive mt-4 text-sm" role="alert">
          {error.message}
        </p>
      ) : (
        <ul className="mt-4 list-inside list-disc text-sm">
          {(requests ?? []).map((row) => (
            <li key={row.id}>
              <span className="font-mono text-xs">{row.id}</span> — {row.title}{" "}
              <span className="text-muted-foreground">({row.status})</span>
            </li>
          ))}
        </ul>
      )}
      {!error && (requests?.length ?? 0) === 0 ? (
        <p className="text-muted-foreground mt-4 text-sm">
          No rows yet. Apply migrations and run <code className="text-xs">npm run db:seed</code>.
        </p>
      ) : null}
    </div>
  );
}
