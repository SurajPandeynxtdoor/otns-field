"use server";

import { redirect } from "next/navigation";

import { setupState } from "@/lib/setup-state";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export type SetupResult = { error?: string } | null;

/**
 * Creates the very first manager login. Only works while the database has no manager at all,
 * so once you've set up, this page can't be used again to make another manager.
 */
export async function createFirstManager(_: SetupResult, f: FormData): Promise<SetupResult> {
  const name = String(f.get("name") ?? "").trim();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const password = String(f.get("password") ?? "");
  const confirm = String(f.get("confirm") ?? "");

  if (name.length < 2) return { error: "Enter your name" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email" };
  if (password.length < 8) return { error: "Use a password of at least 8 characters" };
  if (password !== confirm) return { error: "The two passwords don't match" };

  const state = await setupState();
  if (state.kind !== "needs-manager") return { error: "Setup is already finished. Sign in instead." };

  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name }, app_metadata: { otf_invited: true } });
  if (error || !data.user) return { error: /already/i.test(error?.message ?? "") ? "A login with this email already exists. Delete it in Supabase → Authentication → Users, or use another email." : error?.message ?? "Could not create the login" };

  const { error: e2 } = await admin.from("profiles").update({ role: "manager", name, phone: null, active: true }).eq("id", data.user.id);
  if (e2) return { error: `Login created but could not make it a manager: ${e2.message}` };

  // sign straight in
  const db = await supabaseServer();
  await db.auth.signInWithPassword({ email, password });
  redirect("/");
}
