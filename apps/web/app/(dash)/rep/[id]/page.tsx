import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DatePicker } from "@/components/date-picker";
import { RouteMap } from "@/components/map-loader";
import { Kpi, PageHead, Pill } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { inr, istDate, longDay, time } from "@/lib/format";

export default async function RepDay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string }> }) {
  const { db } = await requireManager();
  const { id } = await params;
  const sp = await searchParams;
  const today = istDate();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const from = new Date(date + "T00:00:00+05:30").toISOString();
  const to = new Date(new Date(from).getTime() + 86400_000).toISOString();

  const { data: rep } = await db.from("profiles").select("id, name, phone, distributor_id").eq("id", id).maybeSingle();
  if (!rep) notFound();

  const [att, visits, pings, orders] = await Promise.all([
    db.from("attendance").select("*").eq("rep_id", id).eq("work_date", date).maybeSingle(),
    db.from("visits").select("*, retailers(name, lat, lng, address)").eq("rep_id", id).eq("work_date", date).order("checkin_at"),
    db.from("location_pings").select("recorded_at, lat, lng, mocked").eq("rep_id", id).gte("recorded_at", from).lt("recorded_at", to).order("recorded_at").limit(1000),
    db.from("orders").select("id, order_no, total, status, retailer_id").eq("rep_id", id).eq("order_date", date),
  ]);
  const vs = visits.data ?? [];
  const photoPaths = vs.map((v) => v.photo_path).filter(Boolean) as string[];
  const signed = photoPaths.length ? (await db.storage.from("photos").createSignedUrls(photoPaths, 3600)).data ?? [] : [];
  const photo = new Map(signed.map((x) => [x.path, x.signedUrl]));
  const orderBy = new Map((orders.data ?? []).map((o) => [o.id, o]));
  const value = (orders.data ?? []).filter((o) => o.status !== "rejected" && o.status !== "cancelled").reduce((s, o) => s + Number(o.total), 0);
  const pts = (pings.data ?? []).map((p) => [Number(p.lat), Number(p.lng)] as [number, number]);
  const mins = (a: string, b: string | null) => (b ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000) : null);

  return (
    <>
      <PageHead title={rep.name} sub={`${longDay(date)} · ${rep.phone ?? ""}`}>
        <div className="flex items-center gap-3">
          <Link href={`/?date=${date}`} className="btn">All reps</Link>
          <Suspense>
            <DatePicker value={date} max={today} />
          </Suspense>
        </div>
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Day" value={att.data ? time(att.data.started_at) : "—"} sub={att.data ? (att.data.ended_at ? `ended ${time(att.data.ended_at)}` : "still on duty") : "did not start"} />
        <Kpi label="Visits" value={String(vs.length)} sub={`${vs.filter((v) => v.outcome === "order").length} with an order`} />
        <Kpi label="Order value" value={inr(value)} sub={`${orders.data?.length ?? 0} orders`} />
        <Kpi label="GPS points" value={String(pts.length)} sub={(pings.data ?? []).some((p) => p.mocked) ? "fake GPS reported" : "recorded"} />
      </div>
      <section className="card mt-4">
        <RouteMap
          height={420}
          trails={pts.length ? [{ id: rep.id, name: rep.name.split(" ")[0], color: "#c8295f", points: pts }] : []}
          outlets={vs.filter((v) => v.retailers && v.retailers.lat != null).map((v, i) => ({ id: v.id, name: `${i + 1}. ${v.retailers!.name}`, lat: Number(v.retailers!.lat), lng: Number(v.retailers!.lng), color: v.outcome === "order" ? "#1f6b4f" : "#6b5d63", flag: v.outside_geofence || v.mocked }))}
        />
      </section>
      <section className="card mt-4 overflow-x-auto">
        <h2 className="mb-2 font-extrabold">Visits</h2>
        <table className="tbl min-w-[760px]">
          <thead>
            <tr>
              <th>#</th>
              <th>Outlet</th>
              <th>In – out</th>
              <th className="num">Minutes</th>
              <th className="num">Distance</th>
              <th>Result</th>
              <th>Photo</th>
            </tr>
          </thead>
          <tbody>
            {vs.map((v, i) => {
              const o = v.order_id ? orderBy.get(v.order_id) : undefined;
              const url = v.photo_path ? photo.get(v.photo_path) : undefined;
              return (
                <tr key={v.id}>
                  <td>{i + 1}</td>
                  <td className="font-bold">{v.retailers?.name ?? "—"}</td>
                  <td>
                    {time(v.checkin_at)} – {time(v.checkout_at)}
                  </td>
                  <td className="num">{mins(v.checkin_at, v.checkout_at) ?? "—"}</td>
                  <td className="num">
                    {v.distance_m ?? "—"} m {v.mocked ? <Pill kind="bad">Fake GPS</Pill> : v.outside_geofence ? <Pill kind="warn">Outside</Pill> : null}
                  </td>
                  <td>{v.outcome === "order" ? <>Order {o ? `${o.order_no} · ${inr(o.total)}` : ""}</> : v.outcome === "no_order" ? <span className="text-muted">No order: {v.no_order_reason}</span> : <Pill kind="pending">Checked in</Pill>}</td>
                  <td>{url ? <a href={url} target="_blank" rel="noreferrer" className="font-bold text-brand">View</a> : <span className="text-muted">—</span>}</td>
                </tr>
              );
            })}
            {!vs.length ? (
              <tr>
                <td colSpan={7} className="text-muted">No visits on this day.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </>
  );
}
