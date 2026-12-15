import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DatePicker } from "@/components/date-picker";
import { RouteMap } from "@/components/map-loader";
import { Kpi, PageHead, Pill } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { countedSteps, haversineM, km1, kmBetween, type Ping } from "@/lib/distance";
import { fetchAll } from "@/lib/fetch-all";
import { inr, istDate, longDay, nowMs, time } from "@/lib/format";

type Visit = {
  id: string;
  checkin_at: string;
  checkout_at: string | null;
  outcome: string | null;
  no_order_reason: string | null;
  order_id: string | null;
  distance_m: number | null;
  outside_geofence: boolean;
  mocked: boolean;
  photo_path: string | null;
  retailers: { name: string; lat: number | null; lng: number | null; address: string | null } | null;
};

// One line of the day's timeline.
type Ev = { at: number; until?: number; kind: "in" | "out" | "visit" | "outlet" | "gap"; node: React.ReactNode };

const mapLink = (lat: number | null | undefined, lng: number | null | undefined) =>
  lat != null && lng != null ? (
    <a className="text-xs font-bold text-brand" href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer">
      map
    </a>
  ) : null;
const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

export default async function RepDay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string }> }) {
  const { db } = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const today = istDate();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const from = new Date(date + "T00:00:00+05:30").toISOString();
  const to = new Date(new Date(from).getTime() + 86400_000).toISOString();

  const { data: rep } = await db.from("profiles").select("id, name, phone, distributor_id").eq("id", id).maybeSingle();
  if (!rep) notFound();

  const [att, visits, pings, orders, added] = await Promise.all([
    db.from("attendance").select("*").eq("rep_id", id).eq("work_date", date).maybeSingle(),
    db.from("visits").select("id, checkin_at, checkout_at, outcome, no_order_reason, order_id, distance_m, outside_geofence, mocked, photo_path, retailers(name, lat, lng, address)").eq("rep_id", id).eq("work_date", date).order("checkin_at"),
    fetchAll<Ping>((a, b) => db.from("location_pings").select("recorded_at, lat, lng, accuracy, mocked").eq("rep_id", id).gte("recorded_at", from).lt("recorded_at", to).order("recorded_at").range(a, b)),
    db.from("orders").select("id, order_no, total, status, retailer_id").eq("rep_id", id).eq("order_date", date),
    db.from("retailers").select("id, name, status, created_at, lat, lng").eq("created_by", id).gte("created_at", from).lt("created_at", to),
  ]);
  const a = att.data;
  const vs = (visits.data ?? []) as unknown as Visit[];
  const photoPaths = vs.map((v) => v.photo_path).filter(Boolean) as string[];
  const signed = photoPaths.length ? (await db.storage.from("photos").createSignedUrls(photoPaths, 3600)).data ?? [] : [];
  const photo = new Map(signed.map((x) => [x.path, x.signedUrl]));
  const orderBy = new Map((orders.data ?? []).map((o) => [o.id, o]));
  const value = (orders.data ?? []).filter((o) => o.status !== "rejected" && o.status !== "cancelled").reduce((s, o) => s + Number(o.total), 0);
  const all = pings.map((p) => ({ ...p, lat: Number(p.lat), lng: Number(p.lng), accuracy: p.accuracy == null ? null : Number(p.accuracy) }));
  const pts = all.map((p) => [p.lat, p.lng] as [number, number]);

  // Kilometres count only between punch-in and punch-out (or now / end of day if still open).
  const start = a ? new Date(a.started_at).getTime() : null;
  const end = a ? (a.ended_at ? new Date(a.ended_at).getTime() : Math.min(nowMs(), new Date(to).getTime())) : null;
  const duty = start != null && end != null ? all.filter((p) => {
    const t = new Date(p.recorded_at).getTime();
    return t >= start - 120_000 && t <= end; // the punch-in point is stamped just before punch-in
  }) : [];
  const steps = countedSteps(duty);
  const totalKm = steps.reduce((s, x) => s + x.m, 0) / 1000;
  // GPS points that arrived after punch-out: save the day's kilometres again so reports match
  let savedKm = a?.km == null ? null : Number(a.km);
  if (a?.ended_at && (savedKm == null || Math.abs(savedKm - totalKm) >= 0.1)) {
    const { data } = await db.rpc("refresh_day_km", { p_rep: id, p_date: date });
    if (data != null) savedKm = Number(data);
  }

  // ---- timeline ----
  const evs: Ev[] = [];
  if (a) {
    evs.push({
      at: start!,
      kind: "in",
      node: (
        <>
          <b>Punched in</b> {mapLink(a.start_lat, a.start_lng)}
          {a.start_lat == null ? <span className="text-xs text-muted"> no GPS at punch-in</span> : null}
        </>
      ),
    });
  }
  vs.forEach((v, i) => {
    const o = v.order_id ? orderBy.get(v.order_id) : undefined;
    const url = v.photo_path ? photo.get(v.photo_path) : undefined;
    evs.push({
      at: new Date(v.checkin_at).getTime(),
      until: v.checkout_at ? new Date(v.checkout_at).getTime() : undefined,
      kind: "visit",
      node: (
        <>
          <b>
            Visit {i + 1}: {v.retailers?.name ?? "outlet"}
          </b>{" "}
          <span className="text-muted">
            {v.checkout_at ? `${dur(new Date(v.checkout_at).getTime() - new Date(v.checkin_at).getTime())} at the outlet` : "still checked in"}
          </span>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            {v.outcome === "order" ? (
              <span className="font-bold text-ok">Order {o ? `${o.order_no} · ${inr(o.total)}` : ""}</span>
            ) : v.outcome === "no_order" ? (
              <span className="text-muted">No order: {v.no_order_reason}</span>
            ) : null}
            <span className="text-muted">{v.distance_m != null ? `${v.distance_m} m from the shop` : "shop location set by this check-in"}</span>
            {v.mocked ? <Pill kind="bad">Fake GPS</Pill> : v.outside_geofence ? <Pill kind="warn">Outside</Pill> : null}
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="font-bold text-brand">
                Photo
              </a>
            ) : null}
          </div>
        </>
      ),
    });
  });
  for (const r of added.data ?? []) {
    evs.push({
      at: new Date(r.created_at).getTime(),
      kind: "outlet",
      node: (
        <>
          <b>Added new outlet: {r.name}</b> <Pill kind={r.status} /> {mapLink(r.lat, r.lng)}
        </>
      ),
    });
  }
  // stretches where the phone sent no location (switched off, no signal, battery saver). The app
  // sends a point every couple of minutes even when standing still, so 15 minutes of nothing means
  // the phone stopped reporting. (Older app versions only sent points while moving, so for them
  // only gaps with real movement are shown.)
  for (let i = 1; i < duty.length; i++) {
    const p = duty[i - 1];
    const q = duty[i];
    const gap = new Date(q.recorded_at).getTime() - new Date(p.recorded_at).getTime();
    const moved = haversineM(p.lat, p.lng, q.lat, q.lng);
    if (gap >= 15 * 60000 && (moved >= 1000 || gap >= 30 * 60000)) {
      evs.push({
        at: new Date(p.recorded_at).getTime(),
        until: new Date(q.recorded_at).getTime(),
        kind: "gap",
        node: (
          <>
            <b className="text-warn">No GPS for {dur(gap)}</b>{" "}
            <span className="text-muted">
              {moved >= 1000
                ? `moved ${km1(moved / 1000)} in a straight line meanwhile (phone off, no signal or battery saver); counted as a straight line, so the road distance was likely more`
                : "phone off, no signal, battery saver, or standing still on an older app version"}
            </span>
          </>
        ),
      });
    }
  }
  if (a?.ended_at) {
    evs.push({
      at: end!,
      kind: "out",
      node: (
        <>
          <b>Punched out</b> {mapLink(a.end_lat, a.end_lng)}{" "}
          <span className="text-muted">
            · {dur(end! - start!)} on duty · {km1(totalKm)} travelled
          </span>
        </>
      ),
    });
  }
  evs.sort((x, y) => x.at - y.at || (x.kind === "in" ? -1 : y.kind === "in" ? 1 : 0));

  // travel legs between one stop and the next
  const rows: React.ReactNode[] = [];
  let lastEnd: number | null = null;
  evs.forEach((e, i) => {
    if (lastEnd != null && e.kind !== "gap") {
      const km = kmBetween(steps, lastEnd, e.at);
      if (km >= 0.1) {
        rows.push(
          <li key={`leg${i}`} className="relative pb-4 pl-8 text-sm text-muted">
            <span className="absolute left-[9px] top-0 h-full border-l-2 border-dashed border-line" aria-hidden />
            Travelled {km1(km)} · {dur(e.at - lastEnd)}
          </li>,
        );
      }
    }
    const dot = { in: "bg-ok", out: "bg-ink", visit: "bg-brand", outlet: "bg-warn", gap: "bg-warn" }[e.kind];
    rows.push(
      <li key={`ev${i}`} className="relative pb-4 pl-8">
        <span className={`absolute left-[3px] top-1.5 h-3.5 w-3.5 rounded-full ring-4 ring-white ${dot}`} aria-hidden />
        <div className="text-xs font-bold text-muted tabular-nums">
          {time(new Date(e.at).toISOString())}
          {e.until ? ` – ${time(new Date(e.until).toISOString())}` : ""}
        </div>
        <div>{e.node}</div>
      </li>,
    );
    if (e.kind !== "gap") lastEnd = Math.max(lastEnd ?? 0, e.until ?? e.at);
  });
  if (a && !a.ended_at) {
    const isToday = date === today;
    if (isToday && end! - (lastEnd ?? start!) >= 0) {
      const km = kmBetween(steps, lastEnd ?? start!, end!);
      if (km >= 0.1) rows.push(<li key="legnow" className="relative pb-4 pl-8 text-sm text-muted">Travelled {km1(km)} since the last stop</li>);
    }
    rows.push(
      <li key="open" className="relative pl-8">
        <span className="absolute left-[3px] top-1.5 h-3.5 w-3.5 rounded-full bg-line ring-4 ring-white" aria-hidden />
        <b className={isToday ? "" : "text-warn"}>{isToday ? "Still on duty" : "Did not punch out"}</b>
        {!isToday ? <div className="text-sm text-muted">Kilometres are counted until the end of that day.</div> : null}
      </li>,
    );
  }

  return (
    <>
      <PageHead title={rep.name} sub={`${longDay(date)} · ${rep.phone ?? ""}`}>
        <div className="flex items-center gap-3">
          <Link href={`/attendance?from=${date}&to=${date}`} className="btn">Attendance</Link>
          <Link href={`/?date=${date}`} className="btn">All reps</Link>
          <Suspense>
            <DatePicker value={date} max={today} />
          </Suspense>
        </div>
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="On duty" value={a ? time(a.started_at) : "—"} sub={a ? (a.ended_at ? `to ${time(a.ended_at)} · ${dur(end! - start!)}` : date === today ? "still on duty" : "no punch-out") : "did not punch in"} />
        <Kpi label="Distance" value={a ? km1(a.ended_at ? savedKm ?? totalKm : totalKm) : "—"} sub={a ? (a.ended_at ? "from punch-in to punch-out" : "so far") : undefined} />
        <Kpi label="Visits" value={String(vs.length)} sub={`${vs.filter((v) => v.outcome === "order").length} with an order${added.data?.length ? ` · ${added.data.length} new outlet${added.data.length > 1 ? "s" : ""}` : ""}`} />
        <Kpi label="Order value" value={inr(value)} sub={`${orders.data?.length ?? 0} orders${all.some((p) => p.mocked) ? " · fake GPS reported" : ""}`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="card">
          <RouteMap
            height={520}
            trails={pts.length ? [{ id: rep.id, name: rep.name.split(" ")[0], color: "#c8295f", points: pts }] : []}
            outlets={vs.filter((v) => v.retailers && v.retailers.lat != null).map((v, i) => ({ id: v.id, name: `${i + 1}. ${v.retailers!.name}`, lat: Number(v.retailers!.lat), lng: Number(v.retailers!.lng), color: v.outcome === "order" ? "#1f6b4f" : "#6b5d63", flag: v.outside_geofence || v.mocked }))}
          />
        </section>
        <section className="card">
          <h2 className="mb-3 font-extrabold">Timeline</h2>
          {rows.length ? <ol>{rows}</ol> : <p className="text-muted">{a ? "Nothing recorded yet." : "Did not punch in on this day."}</p>}
        </section>
      </div>
    </>
  );
}
