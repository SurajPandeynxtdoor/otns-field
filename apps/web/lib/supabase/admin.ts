import "server-only";
import { createClient } from "@supabase/supabase-js";

import { SUPABASE_URL } from "../env";

/**
 * Full-access Supabase client (bypasses row-level security). Only for creating and managing
 * rep logins. Always call requireManager() before using it.
 */
export function supabaseAdmin() {
  const key = (process.env.SUPABASE_SECRET_KEY ?? "").trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set (see SETUP.md)");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const repEmail = (phone: string) => `${phone}@${process.env.REP_EMAIL_DOMAIN || "rep.onlytruth.app"}`;
