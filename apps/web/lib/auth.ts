import "server-only";
import { redirect } from "next/navigation";

import { supabaseServer } from "./supabase/server";

export type Me = { id: string; name: string; role: "rep" | "manager" | "admin" };

/** Returns the signed-in manager, or sends the visitor to the login page. */
export async function requireManager(): Promise<{ me: Me; db: Awaited<ReturnType<typeof supabaseServer>> }> {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: me } = await db.from("profiles").select("id, name, role, active").eq("id", data.user.id).maybeSingle();
  if (!me || !me.active || (me.role !== "manager" && me.role !== "admin")) redirect("/login?error=not-manager");
  return { me: me as Me, db };
}
