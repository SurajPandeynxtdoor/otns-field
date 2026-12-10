import { ActionForm } from "@/components/action-form";
import { OutletImport } from "@/components/outlet-import";
import { PageHead, Pill } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { day } from "@/lib/format";
import type { ExistingOutlet } from "@/lib/outlet-import";

import { decideRetailer, moveOutlet } from "../actions";

type Row = { id: string; name: string; outlet_code: string | null; area: string | null; zone: string | null; owner_name: string | null; phone: string | null; outlet_type: string; beat_id: string; address: string | null; pincode: string | null; status: string; created_at: string; lat: number | null; lng: number | null };

export default async function Outlets({ searchParams }: { searchParams: Promise<{ q?: string; beat?: string; status?: string; dist?: string }> }) {
  const { db, scope } = await requireStaff();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const status = sp.status ?? "active";
  const [beats, reps, dists, all] = await Promise.all([
    db.from("beats").select("id, name, rep_id").order("name"),
    db.from("profiles").select("id, name, role, active"),
    db.from("distributors").select("id, name, code"),
    fetchAll<ExistingOutlet>((a, b) => db.from("retailers").select("id, outlet_code, name, phone, beat_id, distributor_id, area, zone, gstin, status").range(a, b)),
  ]);
  const rows = await fetchAll<Row>((a, b) => {
    let x = db.from("retailers").select("id, name, outlet_code, area, zone, owner_name, phone, outlet_type, beat_id, address, pincode, status, created_at, lat, lng").order("name");
    if (status) x = x.eq("status", status);
    if (sp.beat) x = x.eq("beat_id", sp.beat);
    if (sp.dist === "none") x = x.is("distributor_id", null);
    else if (sp.dist) x = x.eq("distributor_id", sp.dist);
    const term = q.replace(/[%,()]/g, "");
    if (term) x = x.or(`name.ilike.%${term}%,phone.ilike.%${term}%,owner_name.ilike.%${term}%,outlet_code.ilike.%${term}%,area.ilike.%${term}%`);
    return x.range(a, b);
  });
  const repName = new Map((reps.data ?? []).map((r) => [r.id, r.name]));
  const beatList = (beats.data ?? []).map((b) => ({ ...b, label: `${b.name}${b.rep_id ? " · " + (repName.get(b.rep_id) ?? "") : ""}` }));
  const shown = rows.slice(0, 500);
  const distList = [...(dists.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const distLabel = sp.dist === "none" ? "no distributor" : distList.find((d) => d.id === sp.dist)?.name;

  return (
    <>
      <PageHead
        title={`${rows.length} outlets`}
        sub={scope === "all" ? "Search, move outlets between beats, switch an outlet off, or add many at once from your outlet list." : "Your team's outlets. Search, or switch an outlet off."}>
        {scope === "team" ? <a href="/outlets/export" className="btn">Download (CSV)</a> : null}
      </PageHead>
      {scope === "all" ? <OutletImport
        ctx={{
          outlets: all,
          beats: beats.data ?? [],
          reps: (reps.data ?? []).filter((r) => r.role === "rep" && r.active).map((r) => ({ id: r.id, name: r.name })),
          distributors: dists.data ?? [],
        }}
      /> : null}
      <form className="card mb-4 flex flex-wrap items-end gap-3" method="get">
        <label className="min-w-56 flex-1 text-sm">
          <span className="label">Search</span>
          <input name="q" defaultValue={q} placeholder="Shop, outlet code, area, owner or mobile" className="input" />
        </label>
        <label className="text-sm">
          <span className="label">Beat</span>
          <select name="beat" defaultValue={sp.beat ?? ""} className="input">
            <option value="">All</option>
            {beatList.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Distributor</span>
          <select name="dist" defaultValue={sp.dist ?? ""} className="input">
            <option value="">All</option>
            {distList.map((d) => (
              <option key={d.id} value={d.id}>{d.code ? `${d.code} · ${d.name}` : d.name}</option>
            ))}
            <option value="none">No distributor set</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Status</span>
          <select name="status" defaultValue={status} className="input">
            <option value="active">Approved</option>
            <option value="pending">Awaiting approval</option>
            <option value="rejected">Rejected / switched off</option>
            <option value="">All</option>
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
        {distLabel ? (
          <a href={`/outlets/export?dist=${encodeURIComponent(sp.dist ?? "")}`} className="btn" title="Approved and awaiting-approval outlets, in the outlet upload format">
            Download {distLabel} outlets
          </a>
        ) : null}
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl min-w-[900px]">
          <thead>
            <tr>
              <th>Outlet</th>
              <th>Contact</th>
              <th>Address</th>
              <th>Beat</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="font-bold">{r.name}</div>
                  <div className="text-xs text-muted">{[r.outlet_code && r.outlet_code !== r.name ? r.outlet_code : null, r.outlet_type, `since ${day(r.created_at)}`].filter(Boolean).join(" · ")}</div>
                </td>
                <td>
                  {r.owner_name ?? <span className="text-muted">—</span>}
                  <div className="text-xs text-muted">{r.phone ?? "no mobile"}</div>
                </td>
                <td className="max-w-64">
                  {[r.address, r.area, r.zone, r.pincode].filter(Boolean).join(", ") || <span className="text-muted">—</span>}{" "}
                  {r.lat != null && r.lng != null ? (
                    <a className="text-xs font-bold text-brand" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">
                      map
                    </a>
                  ) : (
                    <span className="text-xs text-muted">location set at first check-in</span>
                  )}
                </td>
                <td>
                  {scope === "all" ? <ActionForm action={moveOutlet} className="flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="beat_id" defaultValue={r.beat_id} className="input w-48" aria-label={`Beat for ${r.name}`}>
                      {beatList.map((b) => (
                        <option key={b.id} value={b.id}>{b.label}</option>
                      ))}
                    </select>
                    <button className="btn">Move</button>
                  </ActionForm> : <span className="text-sm">{beatList.find((b) => b.id === r.beat_id)?.label ?? "—"}</span>}
                </td>
                <td><Pill kind={r.status} /></td>
                <td>
                  <ActionForm action={decideRetailer} confirm={r.status === "rejected" ? undefined : `Switch off ${r.name}? Reps will no longer see it.`}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value={r.status === "rejected" ? "active" : "rejected"} />
                    <button className="text-sm font-bold text-brand">{r.status === "rejected" ? "Restore" : r.status === "pending" ? "Reject" : "Switch off"}</button>
                  </ActionForm>
                </td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={6} className="text-muted">No outlets match.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {rows.length > shown.length ? <p className="mt-3 text-sm text-muted">Showing the first 500. Search or filter by beat to narrow down.</p> : null}
      </div>
    </>
  );
}
