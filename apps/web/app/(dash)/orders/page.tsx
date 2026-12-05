import { ActionForm } from "@/components/action-form";
import { PageHead, Pill } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { day, inr, ORDER_STATUSES, STATUS_LABEL, time } from "@/lib/format";
import { loadOrders, parseFilters } from "@/lib/orders-query";

import { setOrderStatus } from "../actions";

export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { db } = await requireManager();
  const sp = await searchParams;
  const f = parseFilters(sp);
  const [orders, dists, reps] = await Promise.all([
    loadOrders(db, f),
    db.from("distributors").select("id, name").order("name"),
    db.from("profiles").select("id, name").eq("role", "rep").order("name"),
  ]);
  const live = orders.filter((o) => o.status !== "rejected" && o.status !== "cancelled");
  const value = live.reduce((s, o) => s + Number(o.total), 0);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHead title={`${orders.length} orders · ${inr(value)}`} sub={f.from === f.to ? day(f.from) : `${day(f.from)} – ${day(f.to)}`}>
        <a href={`/orders/export?${qs}`} className="btn">Download for distributor (CSV)</a>
      </PageHead>

      <form className="card mb-4 flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm">
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={f.from} className="input" />
        </label>
        <label className="text-sm">
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={f.to} className="input" />
        </label>
        <label className="text-sm">
          <span className="label">Status</span>
          <select name="status" defaultValue={f.status} className="input">
            <option value="">Any</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Distributor</span>
          <select name="dist" defaultValue={f.dist} className="input">
            <option value="">All</option>
            {(dists.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Rep</span>
          <select name="rep" defaultValue={f.rep} className="input">
            <option value="">All</option>
            {(reps.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
      </form>

      <ActionForm action={setOrderStatus} className="card">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold">Selected orders:</span>
          <select name="status" className="input w-auto" defaultValue="accepted" aria-label="New status">
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>Mark {STATUS_LABEL[s].toLowerCase()}</option>
            ))}
          </select>
          <button className="btn btn-primary">Update</button>
          <span className="text-muted">Phase 1: update statuses here after the distributor confirms on WhatsApp or by phone.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl min-w-[900px]">
            <thead>
              <tr>
                <th className="w-8"><span className="sr-only">Select</span></th>
                <th>Order</th>
                <th>Outlet</th>
                <th>Rep</th>
                <th>Distributor</th>
                <th>Status</th>
                <th className="num">Value</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <input type="checkbox" name="id" value={o.id} aria-label={`Select ${o.order_no}`} className="h-5 w-5 accent-brand" />
                  </td>
                  <td>
                    <details>
                      <summary className="cursor-pointer font-bold">{o.order_no}</summary>
                      <ul className="mt-1 space-y-0.5 text-xs text-muted">
                        {o.order_items.map((i) => (
                          <li key={i.product_name}>
                            {i.qty} × {i.product_name} @ {inr(i.ptr)}
                          </li>
                        ))}
                        {o.note ? <li>Note: {o.note}</li> : null}
                      </ul>
                    </details>
                    <div className="text-xs text-muted">
                      {day(o.order_date)}, {time(o.placed_at)}
                    </div>
                  </td>
                  <td>
                    <div className="font-bold">{o.retailers?.name}</div>
                    <div className="text-xs text-muted">{o.retailers?.phone}</div>
                  </td>
                  <td>{o.profiles?.name}</td>
                  <td>{o.distributors?.name ?? <span className="text-muted">—</span>}</td>
                  <td><Pill kind={o.status} /></td>
                  <td className="num font-bold">{inr(o.total)}</td>
                </tr>
              ))}
              {!orders.length ? (
                <tr>
                  <td colSpan={7} className="text-muted">No orders match.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </ActionForm>
    </>
  );
}
