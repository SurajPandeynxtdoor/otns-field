import "server-only";
import { redirect } from "next/navigation";

import { supabaseServer } from "./supabase/server";

export type Me = { id: string; name: string; role: "rep" | "manager" | "admin"; team_lead: boolean; tier: "rep" | "sales_manager" | "regional_manager" };
type Db = Awaited<ReturnType<typeof supabaseServer>>;

/**
 * Who may use the dashboard: the manager and admins see everything (scope "all"); a sales
 * manager or regional manager (a rep with that Level on Team) sees only the people below him
 * (scope "team").
 * The database's security rules do the actual limiting, so pages can query normally.
 */
export async function requireStaff(): Promise<{ me: Me; db: Db; scope: "all" | "team" }> {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: me } = await db.from("profiles").select("id, name, role, active, team_lead, tier").eq("id", data.user.id).maybeSingle();
  if (!me || !me.active) redirect("/login?error=not-manager");
  if (me.role === "manager" || me.role === "admin") return { me: me as Me, db, scope: "all" };
  if (me.role === "rep" && me.team_lead) return { me: me as Me, db, scope: "team" };
  redirect("/login?error=not-manager");
}

/** Manager and admins only (catalog, beats, team, imports). Sales managers are sent to the overview. */
export async function requireManager(): Promise<{ me: Me; db: Db }> {
  const { me, db, scope } = await requireStaff();
  if (scope !== "all") redirect("/");
  return { me, db };
}
