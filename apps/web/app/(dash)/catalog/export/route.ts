import { requireManager } from "@/lib/auth";

// The current catalog as a CSV in the layout the importer reads: edit it in Excel and upload it back.
export async function GET() {
  const { db } = await requireManager();
  const { data } = await db.from("products").select("*").order("sort").order("name");
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = ["SKU", "Product", "Short label", "Category", "Pack", "MRP", "GST %", "Retailer landing (incl. GST)", "Pcs per case", "Live", "Sort"];
  const rows = (data ?? []).map((p) => [
    p.sku,
    p.name,
    p.short_name,
    p.category,
    p.pack_size,
    Number(p.mrp),
    Number(p.gst_rate),
    (Math.round(Number(p.ptr) * (1 + Number(p.gst_rate) / 100) * 100) / 100).toFixed(2),
    p.case_size,
    p.active ? "yes" : "no",
    p.sort,
  ]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="only-truth-catalog.csv"' },
  });
}
