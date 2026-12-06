import { requireManager } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";

// All outlets in the layout the outlet importer reads (your outlet-addition format first,
// then optional extra columns). With ?template=1 it's just the headings.
export async function GET(req: Request) {
  const { db } = await requireManager();
  const template = new URL(req.url).searchParams.get("template") === "1";
  const head = ["Area", "Zone", "DistCode", "DistName", "Outlet code", "Route", "Salesman", "Mobile number", "GST", "Outlet name", "Owner", "Address", "Pincode", "Outlet type"];
  type One<T> = T | T[] | null;
  const one = <T,>(x: One<T>): T | null => (Array.isArray(x) ? x[0] ?? null : x);
  type R = { outlet_code: string | null; name: string; area: string | null; zone: string | null; phone: string | null; gstin: string | null; owner_name: string | null; address: string | null; pincode: string | null; outlet_type: string | null; beats: One<{ name: string; profiles: One<{ name: string }> }>; distributors: One<{ name: string; code: string | null }> };
  const rows = template
    ? []
    : (
        await fetchAll<R>(
          (a, b) =>
            db
              .from("retailers")
              .select("outlet_code, name, area, zone, phone, gstin, owner_name, address, pincode, outlet_type, beats(name, profiles(name)), distributors(name, code)")
              .neq("status", "rejected")
              .order("name")
              .range(a, b) as unknown as PromiseLike<{ data: R[] | null; error: { message: string } | null }>,
        )
      ).map((r) => {
        const beat = one(r.beats);
        const dist = one(r.distributors);
        return [r.area, r.zone, dist?.code, dist?.name, r.outlet_code, beat?.name, one(beat?.profiles ?? null)?.name, r.phone, r.gstin, r.name, r.owner_name, r.address, r.pincode, r.outlet_type];
      });
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${template ? "outlet-template" : "only-truth-outlets"}.csv"` },
  });
}
