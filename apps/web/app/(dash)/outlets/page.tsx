import { ActionForm } from "@/components/action-form";
import { PageHead, Pill } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { day } from "@/lib/format";

import { decideRetailer, moveOutlet } from "../actions";

type Row = { id: string; name: string; owner_name: string; phone: string; outlet_type: string; beat_id: string; address: string; pincode: string; status: string; created_at: string; lat: number; lng: number };

export default async function Outlets({ searchParams }: { searchParams: Promise<{ q?: string; beat?: string; status?: string }> }) {
  const { db } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const status = sp.status ?? "active";
  const [beats, reps] = await Promise.all([db.from("beats").select("id, name, rep_id").order("name"), db.from("profiles").select("id, name")]);
  const rows = await fetchAll<Row>((a, b) => {
    let x = db.from("retailers").select("id, name, owner_name, phone, outlet_type, beat_id, address, pincode, status, created_at, lat, lng").order("name");
    if (status) x = x.eq("status", status);
    if (sp.beat) x = x.eq("beat_id", sp.beat);
    if (q) x = x.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,phone.ilike.%${q.replace(/[%,()]/g, "")}%,owner_name.ilike.%${q.replace(/[%,()]/g, "")}%`);
    return x.range(a, b);
  });
  const repName = new Map((reps.data ?? []).map((r) => [r.id, r.name]));
  const beatList = (beats.data ?? []).map((b) => ({ ...b, label: `${b.name}${b.rep_id ? " · " + (repName.get(b.rep_id) ?? "") : ""}` }));
  const shown = rows.slice(0, 500);

  return (
    <>
      <PageHead title={`${rows.length} outlets`} sub="Search, move outlets between beats, or switch an outlet off." />
      <form className="card mb-4 flex flex-wrap items-end gap-3" method="get">
        <label className="min-w-56 flex-1 text-sm">
          <span className="label">Search</span>
          <input name="q" defaultValue={q} placeholder="Shop, owner or mobile" className="input" />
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
          <span className="label">Status</span>
          <select name="status" defaultValue={status} className="input">
            <option value="active">Approved</option>
            <option value="pending">Awaiting approval</option>
            <option value="rejected">Rejected / switched off</option>
            <option value="">All</option>
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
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
                  <div className="text-xs text-muted">
                    {r.outlet_type} · since {day(r.created_at)}
                  </div>
                </td>
                <td>
                  {r.owner_name}
                  <div className="text-xs text-muted">{r.phone}</div>
                </td>
                <td className="max-w-64">
                  {r.address}, {r.pincode}{" "}
                  <a className="text-xs font-bold text-brand" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">
                    map
                  </a>
                </td>
                <td>
                  <ActionForm action={moveOutlet} className="flex flex-wrap gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="beat_id" defaultValue={r.beat_id} className="input w-48" aria-label={`Beat for ${r.name}`}>
                      {beatList.map((b) => (
                        <option key={b.id} value={b.id}>{b.label}</option>
                      ))}
                    </select>
                    <button className="btn">Move</button>
                  </ActionForm>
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
