import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Full-access Supabase client (bypasses row-level security). Only for creating and managing
 * rep logins. Always call requireManager() before using it.
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (see SETUP.md)");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const repEmail = (phone: string) => `${phone}@${process.env.REP_EMAIL_DOMAIN || "rep.onlytruth.app"}`;
