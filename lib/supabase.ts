import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { getSupabasePublicKey, getSupabaseUrl } from "@/utils/supabase/public-env";

const supabaseUrl = getSupabaseUrl();
const supabasePublicKey = getSupabasePublicKey();
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase =
  supabaseUrl && supabasePublicKey
    ? createSupabaseClient(supabaseUrl, supabasePublicKey)
    : null;

/** Server-side only — bypasses RLS for SQL execution in API routes */
export const supabaseAdmin =
  supabaseUrl && supabaseServiceKey
    ? createSupabaseClient(supabaseUrl, supabaseServiceKey)
    : null;

export function isSupabaseConfigured(): boolean {
  return supabase !== null;
}
