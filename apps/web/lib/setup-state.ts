import "server-only";

import { connection } from "next/server";

import { publicEnvProblems } from "./env";
import { supabaseAdmin } from "./supabase/admin";

export type SetupState =
  | { kind: "missing-env"; missing: string[] }
  | { kind: "unreachable"; detail: string }
  | { kind: "no-database"; detail: string }
  | { kind: "needs-manager" }
  | { kind: "done" };

/** Works out how far the first-time setup has got, so /setup and /login can guide the user. */
export async function setupState(): Promise<SetupState> {
  await connection(); // always check live, never at build time
  const missing = publicEnvProblems();
  const secret = (process.env.SUPABASE_SECRET_KEY ?? "").trim();
  if (!secret) missing.push("SUPABASE_SECRET_KEY is missing");
  else if (secret.includes("sb_publishable_")) missing.push("SUPABASE_SECRET_KEY contains the Publishable key; use the Secret key (sb_secret_…)");
  if (missing.length) return { kind: "missing-env", missing };
  try {
    const { count, error } = await supabaseAdmin().from("profiles").select("id", { count: "exact", head: true }).in("role", ["manager", "admin"]);
    if (error) return { kind: unreachable(error.message) ? "unreachable" : "no-database", detail: error.message };
    return count ? { kind: "done" } : { kind: "needs-manager" };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return { kind: unreachable(detail) ? "unreachable" : "no-database", detail };
  }
}

const unreachable = (m: string) => /fetch failed|ENOTFOUND|ECONNREFUSED|getaddrinfo|Invalid API key|invalid.*key|Unauthorized|JWT/i.test(m);
