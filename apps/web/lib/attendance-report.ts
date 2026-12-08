import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchAll } from "./fetch-all";
import { addDays, istDate } from "./format";

export type AttRow = {
  date: string;
  repId: string;
  rep: string;
  phone: string | null;
  started_at: string | null;
  ended_at: string | null;
  hours: number | null;
  km: number | null;
  visits: number;
  orders: number;
  value: number;
  newOutlets: number;
  status: "present" | "on duty" | "no punch-out" | "absent";
};

export function parseRange(sp: { from?: string; to?: string }) {
  const ok = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const today = istDate();
  let to = ok(sp.to) ?? today;
  let from = ok(sp.from) ?? to;
  if (from > to) [from, to] = [to, from];
  if (addDays(from, 62) < to) from = addDays(to, -62); // keep it to about two months
  return { from, to, today };
}

/** One row per rep per day in the range. Reps who didn't punch in are listed as absent. */
export async function loadAttendance(db: SupabaseClient, from: string, to: string, repId?: string): Promise<AttRow[]> {
  const today = istDate();
  const fromTs = new Date(from + "T00:00:00+05:30").toISOString();
  const toTs = new Date(addDays(to, 1) + "T00:00:00+05:30").toISOString();
  const [reps, att, visits, orders, outlets] = await Promise.all([
    db.from("profiles").select("id, name, phone, active").eq("role", "rep").order("name"),
    fetchAll<{ rep_id: string; work_date: string; started_at: string; ended_at: string | null; km: number | null }>((a, b) => {
      let q = db.from("attendance").select("rep_id, work_date, started_at, ended_at, km").gte("work_date", from).lte("work_date", to);
      if (repId) q = q.eq("rep_id", repId);
      return q.range(a, b);
    }),
    fetchAll<{ rep_id: string; work_date: string }>((a, b) => {
      let q = db.from("visits").select("rep_id, work_date").gte("work_date", from).lte("work_date", to);
      if (repId) q = q.eq("rep_id", repId);
      return q.range(a, b);
    }),
    fetchAll<{ rep_id: string; order_date: string; total: number; status: string }>((a, b) => {
      let q = db.from("orders").select("rep_id, order_date, total, status").gte("order_date", from).lte("order_date", to);
      if (repId) q = q.eq("rep_id", repId);
      return q.range(a, b);
    }),
    fetchAll<{ created_by: string | null; created_at: string }>((a, b) => {
      let q = db.from("retailers").select("created_by, created_at").gte("created_at", fromTs).lt("created_at", toTs).not("created_by", "is", null);
      if (repId) q = q.eq("created_by", repId);
      return q.range(a, b);
    }),
  ]);
  const k = (rep: string, d: string) => `${rep}|${d}`;
  const count = new Map<string, { visits: number; orders: number; value: number; newOutlets: number }>();
  const bump = (key: string) => {
    let c = count.get(key);
    if (!c) count.set(key, (c = { visits: 0, orders: 0, value: 0, newOutlets: 0 }));
    return c;
  };
  for (const v of visits) bump(k(v.rep_id, v.work_date)).visits++;
  for (const o of orders) {
    if (o.status === "rejected" || o.status === "cancelled") continue;
    const c = bump(k(o.rep_id, o.order_date));
    c.orders++;
    c.value += Number(o.total);
  }
  for (const r of outlets) bump(k(r.created_by!, istDate(new Date(r.created_at)))).newOutlets++;
  const attBy = new Map(att.map((a) => [k(a.rep_id, a.work_date), a]));

  const people = (reps.data ?? []).filter((r) => (repId ? r.id === repId : true));
  const rows: AttRow[] = [];
  for (let d = to; d >= from; d = addDays(d, -1)) {
    for (const r of people) {
      const a = attBy.get(k(r.id, d));
      if (!a && !r.active) continue; // switched-off reps only show on days they worked
      const c = count.get(k(r.id, d)) ?? { visits: 0, orders: 0, value: 0, newOutlets: 0 };
      const endMs = a?.ended_at ? new Date(a.ended_at).getTime() : null;
      rows.push({
        date: d,
        repId: r.id,
        rep: r.name,
        phone: r.phone,
        started_at: a?.started_at ?? null,
        ended_at: a?.ended_at ?? null,
        hours: a && endMs ? (endMs - new Date(a.started_at).getTime()) / 3600_000 : null,
        km: a?.km == null ? null : Number(a.km),
        ...c,
        status: !a ? "absent" : a.ended_at ? "present" : d === today ? "on duty" : "no punch-out",
      });
    }
  }
  return rows;
}
