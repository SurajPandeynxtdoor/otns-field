import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { DatePicker } from "@/components/date-picker";
import { RouteMap } from "@/components/map-loader";
import { Kpi, PageHead, Pill } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { repColor } from "@/lib/colors";
import { fetchAll } from "@/lib/fetch-all";
import { inr, istDate, istWeekday, longDay, time } from "@/lib/format";

type Trail = { rep_id: string; points: [number, number][] | null; last_at: string | null; km: number | null; mocked_count: number; ping_count: number };

export default async function Overview({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db } = await requireManager();
  const today = istDate();
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const weekday = istWeekday(new Date(date + "T06:30:00Z"));

  const [reps, beats, att, trails, pending] = await Promise.all([
    db.from("profiles").select("id, name, phone").eq("role", "rep").eq("active", true).order("name"),
    db.from("beats").select("id, name, rep_id, days").eq("active", true),
    db.from("attendance").select("rep_id, started_at, ended_at").eq("work_date", date),
    db.rpc("rep_trails", { p_date: date }),
    db.from("retailers").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const [outlets, visits, orders] = await Promise.all([
    fetchAll<{ id: string; name: string; beat_id: string; lat: number; lng: number }>((a, b) => db.from("retailers").select("id, name, beat_id, lat, lng").eq("status", "active").range(a, b)),
    fetchAll<{ rep_id: string; retailer_id: string; checkin_at: string; outcome: string | null; distance_m: number | null; outside_geofence: boolean; mocked: boolean }>((a, b) =>
      db.from("visits").select("rep_id, retailer_id, checkin_at, outcome, distance_m, outside_geofence, mocked").eq("work_date", date).range(a, b),
    ),
    fetchAll<{ rep_id: string; total: number; status: string }>((a, b) => db.from("orders").select("rep_id, total, status").eq("order_date", date).not("status", "in", "(rejected,cancelled)").range(a, b)),
  ]);

  const outletName = new Map(outlets.map((o) => [o.id, o.name]));
  const trailBy = new Map(((trails.data ?? []) as Trail[]).map((t) => [t.rep_id, t]));
  const attBy = new Map((att.data ?? []).map((a) => [a.rep_id, a]));

  const rows = (reps.data ?? []).map((r, i) => {
    const beat = (beats.data ?? []).find((b) => b.rep_id === r.id && (b.days as number[]).includes(weekday));
    const plan = beat ? outlets.filter((o) => o.beat_id === beat.id).length : 0;
    const vs = visits.filter((v) => v.rep_id === r.id);
    const os = orders.filter((o) => o.rep_id === r.id);
    const tr = trailBy.get(r.id);
    return {
      r,
      color: repColor(i),
      beat,
      plan,
      vs,
      productive: vs.filter((v) => v.outcome === "order").length,
      value: os.reduce((s, o) => s + Number(o.total), 0),
      orders: os.length,
      a: attBy.get(r.id),
      tr,
    };
  });

  const visitsN = visits.length;
  const productive = visits.filter((v) => v.outcome === "order").length;
  const value = orders.reduce((s, o) => s + Number(o.total), 0);
  const started = rows.filter((x) => x.a).length;
  const onField = rows.filter((x) => x.a && !x.a.ended_at).length;
  const planned = rows.reduce((s, x) => s + x.plan, 0);

  const alerts: { kind: string; text: React.ReactNode }[] = [];
  for (const x of rows) {
    for (const v of x.vs) {
      if (v.mocked) alerts.push({ kind: "bad", text: <>Fake GPS: <b>{x.r.name}</b> at {outletName.get(v.retailer_id) ?? "an outlet"}, {time(v.checkin_at)}</> });
      else if (v.outside_geofence) alerts.push({ kind: "warn", text: <><b>{x.r.name}</b> checked in {v.distance_m} m away from {outletName.get(v.retailer_id) ?? "an outlet"} at {time(v.checkin_at)}</> });
    }
    if (x.tr && x.tr.mocked_count > 0) alerts.push({ kind: "bad", text: <><b>{x.r.name}</b>&apos;s phone reported fake GPS {x.tr.mocked_count} times</> });
    if (!x.a && date === today && x.beat) alerts.push({ kind: "muted", text: <><b>{x.r.name}</b> hasn&apos;t punched in ({x.beat.name})</> });
  }
  if ((pending.count ?? 0) > 0) alerts.unshift({ kind: "pending", text: <>{pending.count} new outlet{pending.count === 1 ? "" : "s"} waiting. <Link className="font-bold text-brand" href="/approvals">Review</Link></> });

  const visitedColor = new Map<string, { color: string; flag: boolean; label: string }>();
  rows.forEach((x) => x.vs.forEach((v) => visitedColor.set(v.retailer_id, { color: x.color, flag: v.outside_geofence || v.mocked, label: `${outletName.get(v.retailer_id)} · ${x.r.name} ${time(v.checkin_at)}` })));

  return (
    <>
      {date === today ? <AutoRefresh seconds={60} /> : null}
      <PageHead title={visitsN ? `${inr(value)} ordered from ${visitsN} outlet visits` : "No outlet visits yet"} sub={`${longDay(date)}${date === today ? " · updates every minute" : ""}`}>
        <Suspense>
          <DatePicker value={date} max={today} />
        </Suspense>
      </PageHead>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Reps on field" value={`${onField} / ${rows.length}`} sub={`${started - onField} punched out · ${rows.length - started} not punched in`} />
        <Kpi label="Outlet visits" value={String(visitsN)} sub={`of ${planned} planned in the day's beats`} />
        <Kpi label="Productive calls" value={visitsN ? `${Math.round((productive / visitsN) * 100)}%` : "—"} sub={`${productive} visits ended in an order`} />
        <Kpi label="Order value" value={inr(value)} sub={`${orders.length} orders · avg ${inr(orders.length ? value / orders.length : 0)}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold">Routes</h2>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {rows.filter((x) => x.tr).map((x) => (
                <span key={x.r.id} className="flex items-center gap-1.5">
                  <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                  {x.r.name.split(" ")[0]}
                </span>
              ))}
            </div>
          </div>
          <RouteMap
            outlets={outlets.filter((o) => o.lat != null && o.lng != null).map((o) => {
              const v = visitedColor.get(o.id);
              return { id: o.id, name: o.name, lat: Number(o.lat), lng: Number(o.lng), color: v?.color, flag: v?.flag, label: v?.label };
            })}
            trails={rows.filter((x) => x.tr?.points?.length).map((x) => ({ id: x.r.id, name: x.r.name.split(" ")[0], color: x.color, points: x.tr!.points! }))}
          />
          <p className="mt-2 text-xs text-muted">Lines are GPS trails. Coloured dots are outlets visited; orange rings are geofence or fake-GPS flags; grey dots are not visited.</p>
        </section>
        <section className="card">
          <h2 className="mb-2 font-extrabold">Needs attention</h2>
          {alerts.length ? (
            <ul className="divide-y divide-line text-sm">
              {alerts.slice(0, 30).map((a, i) => (
                <li key={i} className="flex items-start gap-2 py-2.5">
                  <Pill kind={a.kind}>{a.kind === "bad" ? "Fraud" : a.kind === "warn" ? "Geofence" : a.kind === "pending" ? "Approval" : "Absent"}</Pill>
                  <span>{a.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">All clear.</p>
          )}
        </section>
      </div>

      <section className="card mt-4 overflow-x-auto">
        <h2 className="mb-2 font-extrabold">Rep activity</h2>
        <table className="tbl min-w-[860px]">
          <thead>
            <tr>
              <th>Rep</th>
              <th>Beat</th>
              <th>Day</th>
              <th className="num">Visits</th>
              <th className="num">Productive</th>
              <th className="num">Orders</th>
              <th className="num">Value</th>
              <th className="num">Km</th>
              <th>Last GPS</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.r.id}>
                <td>
                  <Link href={`/rep/${x.r.id}?date=${date}`} className="flex items-center gap-2 font-bold hover:text-brand">
                    <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
                    {x.r.name}
                  </Link>
                </td>
                <td>{x.beat?.name ?? <span className="text-muted">none</span>}</td>
                <td>{x.a ? `${time(x.a.started_at)}${x.a.ended_at ? " – " + time(x.a.ended_at) : ""}` : <Pill kind="muted">Not punched in</Pill>}</td>
                <td className="num">
                  {x.vs.length} / {x.plan}
                </td>
                <td className="num">{x.vs.length ? `${Math.round((x.productive / x.vs.length) * 100)}%` : "—"}</td>
                <td className="num">{x.orders}</td>
                <td className="num">{inr(x.value)}</td>
                <td className="num">{x.tr?.km ?? "—"}</td>
                <td>{x.tr?.last_at ? time(x.tr.last_at) : "—"}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={9} className="text-muted">
                  No reps yet. Add them on the <Link href="/team" className="font-bold text-brand">Team</Link> page.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </>
  );
}
