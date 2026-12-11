import { ActionForm } from "@/components/action-form";
import { TeamImport } from "@/components/team-import";
import { PageHead, Pill } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

import { addAdmin, addRep, saveDistributor, saveSettings, updateRep } from "../actions";

type Dist = { id: string; name: string; code?: string | null; city: string | null; phone: string | null; gstin: string | null; active?: boolean };

function DistSelect({ list, value }: { list: Dist[]; value?: string | null }) {
  return (
    <select name="distributor_id" defaultValue={value ?? ""} className="input">
      <option value="">No distributor</option>
      {list.map((d) => (
        <option key={d.id} value={d.id}>{d.name}</option>
      ))}
    </select>
  );
}

export default async function Team() {
  const { db, me } = await requireManager();
  const [reps, dists, settings] = await Promise.all([
    db.from("profiles").select("id, name, phone, role, distributor_id, active, tier, reports_to").order("active", { ascending: false }).order("name"),
    db.from("distributors").select("*").order("name"),
    db.from("settings").select("*").maybeSingle(),
  ]);
  const { data: beatList } = await db.from("beats").select("id, name, rep_id, distributor_id");
  const distList = (dists.data ?? []) as Dist[];
  const people = reps.data ?? [];
  const repRows = people.filter((p) => p.role === "rep");
  const leads = repRows.filter((p) => p.tier !== "rep" && p.active).sort((a, b) => (a.tier === b.tier ? a.name.localeCompare(b.name) : a.tier === "regional_manager" ? -1 : 1));
  const teamSize = new Map<string, number>();
  for (const r of repRows) if (r.reports_to && r.active) teamSize.set(r.reports_to, (teamSize.get(r.reports_to) ?? 0) + 1);
  const staff = people.filter((p) => p.role !== "rep");
  // emails of dashboard accounts (reps sign in with their mobile number instead)
  const emails = new Map<string, string>();
  const { data: users } = await supabaseAdmin().auth.admin.listUsers({ perPage: 1000 });
  for (const u of users?.users ?? []) if (u.email) emails.set(u.id, u.email);
  const isManager = me.role === "manager";

  return (
    <>
      <PageHead title="Team" sub="Reps sign in to the app with their mobile number and a 6-digit PIN you set here." />
      {(() => {
        const ctx = {
          people: people.map((p) => ({ id: p.id, name: p.name, phone: p.phone, role: p.role, distributor_id: p.distributor_id, active: p.active, tier: p.tier, reports_to: p.reports_to })),
          distributors: distList.map((d) => ({ id: d.id, name: d.name, code: d.code ?? null, city: d.city ?? null, phone: d.phone ?? null, gstin: d.gstin ?? null, active: d.active ?? true })),
          beats: (beatList ?? []).map((b) => ({ id: b.id, name: b.name, rep_id: b.rep_id })),
        };
        return (
          <details className="mb-4" open={!people.some((p) => p.role === "rep")}>
            <summary className="mb-3 cursor-pointer text-sm font-bold text-brand">Upload salesmen or distributors from a spreadsheet</summary>
            <TeamImport kind="salesmen" ctx={ctx} />
            <TeamImport kind="distributors" ctx={ctx} />
          </details>
        );
      })()}

      <section className="card mb-4">
        <h2 className="mb-3 font-extrabold">Add a rep</h2>
        <ActionForm action={addRep} className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 text-sm">
            <span className="label">Name</span>
            <input name="name" required className="input" />
          </label>
          <label className="text-sm">
            <span className="label">Mobile</span>
            <input name="phone" required inputMode="numeric" maxLength={10} pattern="[6-9][0-9]{9}" className="input w-36" />
          </label>
          <label className="text-sm">
            <span className="label">PIN (6 digits)</span>
            <input name="pin" required inputMode="numeric" maxLength={6} pattern="[0-9]{6}" className="input w-28" />
          </label>
          <label className="text-sm">
            <span className="label">Distributor</span>
            <DistSelect list={distList} />
          </label>
          <button className="btn btn-primary">Add rep</button>
        </ActionForm>
      </section>

      <section className="card mb-4 overflow-x-auto">
        <h2 className="font-extrabold">Reps</h2>
        <p className="mb-2 text-sm text-muted">
          Three levels: <b>Sales rep</b> → <b>Sales manager</b> → <b>Regional manager</b>. Set each person&apos;s <b>Level</b>, then under <b>Reports to</b> pick
          his sales manager (for reps) or regional manager (for sales managers). Managers of both levels use the app like any rep, and can also sign in to this
          dashboard with their mobile number and PIN to see everyone below them (live map, timelines, attendance, orders, outlets), approve their new outlets and
          update their orders.
        </p>
        {repRows.length ? (
          <div className="min-w-[820px] divide-y divide-line">
            {repRows.map((r) => (
              <ActionForm key={r.id} action={updateRep} className="flex flex-wrap items-end gap-3 py-3">
                <input type="hidden" name="id" value={r.id} />
                <label className="min-w-44 flex-1 text-sm">
                  <span className="label">Name</span>
                  <input name="name" defaultValue={r.name} className="input" />
                </label>
                <div className="w-28 text-sm">
                  <span className="label">Mobile</span>
                  <div className="flex min-h-10 items-center">{r.phone ?? "—"}</div>
                </div>
                <label className="text-sm">
                  <span className="label">Main distributor</span>
                  <DistSelect list={distList} value={r.distributor_id} />
                  {(() => {
                    // distributors he also works for, through his routes
                    const others = [...new Set((beatList ?? []).filter((b) => b.rep_id === r.id && b.distributor_id && b.distributor_id !== r.distributor_id).map((b) => b.distributor_id!))]
                      .map((id) => distList.find((d) => d.id === id)?.name)
                      .filter(Boolean);
                    return others.length ? <span className="mt-1 block max-w-48 text-xs text-muted">Also via routes: {others.join(", ")}</span> : null;
                  })()}
                </label>
                <label className="text-sm">
                  <span className="label">Reports to</span>
                  <select name="reports_to" defaultValue={r.reports_to ?? ""} className="input w-44">
                    <option value="">Nobody</option>
                    {leads.filter((l) => l.id !== r.id).map((l) => (
                      <option key={l.id} value={l.id}>{l.name} ({l.tier === "regional_manager" ? "RM" : "SM"})</option>
                    ))}
                    {r.reports_to && !leads.some((l) => l.id === r.reports_to) ? <option value={r.reports_to}>(no longer a manager)</option> : null}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="label">New PIN</span>
                  <input name="pin" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" placeholder="unchanged" className="input w-28" />
                </label>
                <label className="text-sm" title="Sales managers and regional managers also sign in to this dashboard with their mobile and PIN, and see everyone below them">
                  <span className="label">Level{r.tier !== "rep" ? ` · ${teamSize.get(r.id) ?? 0} report to him` : ""}</span>
                  <select name="tier" defaultValue={r.tier} className="input w-40">
                    <option value="rep">Sales rep</option>
                    <option value="sales_manager">Sales manager</option>
                    <option value="regional_manager">Regional manager</option>
                  </select>
                </label>
                <label className="flex min-h-10 items-center gap-2 text-sm font-bold">
                  <input type="checkbox" name="active" defaultChecked={r.active} className="h-5 w-5 accent-ok" />
                  Can sign in
                </label>
                <button className="btn">Save</button>
              </ActionForm>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">No reps yet. Add one above.</p>
        )}
      </section>

      <section className="card mb-4 overflow-x-auto">
        <h2 className="font-extrabold">Dashboard accounts</h2>
        <p className="mb-3 text-sm text-muted">
          Admins can do everything in this dashboard. Only the manager can add admins, switch them off or reset their passwords.
        </p>
        {isManager ? (
          <ActionForm action={addAdmin} className="mb-3 flex flex-wrap items-end gap-3 rounded-xl bg-bg p-3">
            <label className="min-w-44 flex-1 text-sm">
              <span className="label">Admin&apos;s name</span>
              <input name="name" required className="input" />
            </label>
            <label className="min-w-56 flex-1 text-sm">
              <span className="label">Email (they sign in with this)</span>
              <input name="email" type="email" required className="input" />
            </label>
            <label className="text-sm">
              <span className="label">Starting password (8+)</span>
              <input name="password" required minLength={8} className="input w-44" autoComplete="new-password" />
            </label>
            <button className="btn btn-primary">Add admin</button>
            <span className="basis-full text-xs text-muted">Share the password with them privately. You can reset it here any time.</span>
          </ActionForm>
        ) : null}
        <div className="min-w-[720px] divide-y divide-line">
          {staff.map((r) => {
            const canEdit = isManager || r.id === me.id;
            return (
              <ActionForm key={r.id} action={updateRep} className="flex flex-wrap items-end gap-3 py-3">
                <input type="hidden" name="id" value={r.id} />
                <label className="min-w-44 flex-1 text-sm">
                  <span className="label">
                    Name <Pill kind={r.role === "manager" ? "ok" : "muted"}>{r.role === "manager" ? "Manager" : "Admin"}</Pill>
                    {r.id === me.id ? <span className="ml-1 text-xs text-muted">(you)</span> : null}
                  </span>
                  <input name="name" defaultValue={r.name} className="input" disabled={!canEdit} />
                </label>
                <div className="min-w-56 text-sm">
                  <span className="label">Email</span>
                  <div className="flex min-h-10 items-center break-all">{emails.get(r.id) ?? "—"}</div>
                </div>
                {canEdit ? (
                  <>
                    <label className="text-sm">
                      <span className="label">New password</span>
                      <input name="pin" type="password" minLength={8} placeholder="unchanged" className="input w-40" autoComplete="new-password" />
                    </label>
                    {r.id !== me.id ? (
                      <label className="flex min-h-10 items-center gap-2 text-sm font-bold">
                        <input type="checkbox" name="active" defaultChecked={r.active} className="h-5 w-5 accent-ok" />
                        Can sign in
                      </label>
                    ) : (
                      <input type="hidden" name="active" value="on" />
                    )}
                    <button className="btn">Save</button>
                  </>
                ) : (
                  <span className="flex min-h-10 items-center">{r.active ? <Pill kind="ok">Active</Pill> : <Pill kind="muted">Switched off</Pill>}</span>
                )}
              </ActionForm>
            );
          })}
        </div>
      </section>

      <section className="card mb-4">
        <h2 className="mb-2 font-extrabold">Distributors</h2>
        <div className="divide-y divide-line">
          {[...distList, null].map((d) => (
            <ActionForm key={d?.id ?? "new"} action={saveDistributor} className="flex flex-wrap items-end gap-3 py-3">
              {d ? <input type="hidden" name="id" value={d.id} /> : null}
              <label className="min-w-48 flex-1 text-sm">
                <span className="label">{d ? "Name" : "New distributor"}</span>
                <input name="name" defaultValue={d?.name} required className="input" />
              </label>
              <label className="text-sm">
                <span className="label">Area</span>
                <input name="city" defaultValue={d?.city ?? ""} className="input w-36" />
              </label>
              <label className="text-sm">
                <span className="label">Phone</span>
                <input name="phone" defaultValue={d?.phone ?? ""} className="input w-36" />
              </label>
              <label className="text-sm">
                <span className="label">GSTIN</span>
                <input name="gstin" defaultValue={d?.gstin ?? ""} maxLength={15} className="input w-44 uppercase" />
              </label>
              <button className={d ? "btn" : "btn btn-primary"}>{d ? "Save" : "Add"}</button>
            </ActionForm>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-2 font-extrabold">Tracking settings</h2>
        <ActionForm action={saveSettings} className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="label">Check-in geofence (metres)</span>
            <input name="geofence_m" defaultValue={settings.data?.geofence_m ?? 100} inputMode="numeric" className="input w-28 text-right" />
          </label>
          <label className="text-sm">
            <span className="label">GPS point every (seconds)</span>
            <input name="ping_interval_s" defaultValue={settings.data?.ping_interval_s ?? 120} inputMode="numeric" className="input w-28 text-right" />
          </label>
          <button className="btn btn-primary">Save</button>
          <span className="basis-full text-xs text-muted">Shorter GPS intervals give smoother routes but use more battery. 120 seconds is a good balance.</span>
        </ActionForm>
      </section>
    </>
  );
}
