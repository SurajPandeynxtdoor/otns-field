import Link from "next/link";

import { Kpi, PageHead, Pill } from "@/components/ui";
import { loadAttendance, parseRange } from "@/lib/attendance-report";
import { requireManager } from "@/lib/auth";
import { km1 } from "@/lib/distance";
import { day, inr, time } from "@/lib/format";

const TONE = { present: "ok", "on duty": "active", "no punch-out": "warn", absent: "bad" } as const;
const hrs = (h: number | null) => (h == null ? "—" : `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")} m`);

export default async function Attendance({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; rep?: string; show?: string }> }) {
  const { db } = await requireManager();
  const sp = await searchParams;
  const { from, to, today } = parseRange(sp);
  const repId = sp.rep || undefined;
  const [all, reps] = await Promise.all([loadAttendance(db, from, to, repId), db.from("profiles").select("id, name").eq("role", "rep").order("name")]);
  const rows = sp.show === "worked" ? all.filter((r) => r.status !== "absent") : all;
  const worked = all.filter((r) => r.status !== "absent");
  const totalKm = worked.reduce((s, r) => s + (r.km ?? 0), 0);
  const qs = new URLSearchParams({ from, to, ...(repId ? { rep: repId } : {}) }).toString();

  return (
    <>
      <PageHead title="Attendance" sub={`${from === to ? day(from) : `${day(from)} – ${day(to)}`} · punch-in, punch-out and kilometres travelled`}>
        <a href={`/attendance/export?${qs}`} className="btn">Download (CSV)</a>
      </PageHead>
      <form className="card mb-4 flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm">
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={from} max={today} className="input" />
        </label>
        <label className="text-sm">
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={to} max={today} className="input" />
        </label>
        <label className="text-sm">
          <span className="label">Salesman</span>
          <select name="rep" defaultValue={repId ?? ""} className="input">
            <option value="">All</option>
            {(reps.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Show</span>
          <select name="show" defaultValue={sp.show ?? ""} className="input">
            <option value="">Everyone, incl. absent</option>
            <option value="worked">Only days worked</option>
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
      </form>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Days worked" value={String(worked.length)} sub={`${all.length - worked.length} absent`} />
        <Kpi label="Total distance" value={km1(totalKm)} sub="finished days only" />
        <Kpi label="Visits" value={String(worked.reduce((s, r) => s + r.visits, 0))} />
        <Kpi label="Order value" value={inr(worked.reduce((s, r) => s + r.value, 0))} sub={`${worked.reduce((s, r) => s + r.orders, 0)} orders`} />
      </div>
      <div className="card overflow-x-auto">
        <table className="tbl min-w-[900px]">
          <thead>
            <tr>
              <th>Day</th>
              <th>Salesman</th>
              <th>Status</th>
              <th>Punch in</th>
              <th>Punch out</th>
              <th className="num">Hours</th>
              <th className="num">Distance</th>
              <th className="num">Visits</th>
              <th className="num">Orders</th>
              <th className="num">New outlets</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.repId}${r.date}`}>
                <td className="whitespace-nowrap">{day(r.date)}</td>
                <td className="font-bold">{r.rep}</td>
                <td><Pill kind={TONE[r.status]}>{r.status}</Pill></td>
                <td>{time(r.started_at)}</td>
                <td>{time(r.ended_at)}</td>
                <td className="num">{hrs(r.hours)}</td>
                <td className="num">{r.status === "present" ? km1(r.km) : <span className="text-muted">{r.status === "absent" ? "—" : "after punch-out"}</span>}</td>
                <td className="num">{r.visits}</td>
                <td className="num">{r.orders ? `${r.orders} · ${inr(r.value)}` : "0"}</td>
                <td className="num">{r.newOutlets}</td>
                <td>{r.status !== "absent" ? <Link href={`/rep/${r.repId}?date=${r.date}`} className="text-sm font-bold text-brand">Timeline</Link> : null}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={11} className="text-muted">No salesmen yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
