import { loadAttendance, parseRange } from "@/lib/attendance-report";
import { requireStaff } from "@/lib/auth";

// Attendance and kilometres as a CSV (for travel allowance, payroll), same filters as the page.
export async function GET(req: Request) {
  const { db } = await requireStaff();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { from, to } = parseRange(sp);
  const rows = await loadAttendance(db, from, to, sp.rep || undefined);
  const t = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(iso)) : "");
  const head = ["Date", "Salesman", "Mobile", "Status", "Punch in", "Punch out", "Hours", "Km", "Visits", "Orders", "Order value", "New outlets"];
  const body = rows.map((r) => [r.date, r.rep, r.phone, r.status, t(r.started_at), t(r.ended_at), r.hours == null ? "" : r.hours.toFixed(2), r.km ?? "", r.visits, r.orders, Math.round(r.value), r.newOutlets]);
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "﻿" + [head, ...body].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${from}${from === to ? "" : `-to-${to}`}.csv"` },
  });
}
