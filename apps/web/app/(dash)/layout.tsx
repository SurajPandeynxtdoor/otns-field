import { Nav } from "@/components/nav";
import { requireStaff } from "@/lib/auth";

import { signOut } from "./actions";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const { me, db, scope } = await requireStaff();
  let pending = db.from("retailers").select("id", { count: "exact", head: true }).eq("status", "pending");
  if (scope === "team") pending = pending.neq("created_by", me.id); // his own new outlets wait for the manager
  const { count } = await pending;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-[1000] border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-brand text-sm font-extrabold text-white">OT</span>
            <div className="leading-tight">
              <div className="font-extrabold">Only Truth Field</div>
              <div className="text-xs text-muted">{me.role === "admin" ? "Dashboard admin" : me.role === "manager" ? "Manager" : me.tier === "regional_manager" ? "Regional manager · your region" : "Sales manager · your team"}</div>
            </div>
          </div>
          <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
            <Nav pending={count ?? 0} scope={scope} />
          </div>
          <form action={signOut} className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-muted">{me.name}</span>
            <button className="font-bold text-brand">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-6">{children}</main>
    </div>
  );
}
