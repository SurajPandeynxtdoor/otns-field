import { requireStaff } from "@/lib/auth";
import { loadOrders, parseFilters } from "@/lib/orders-query";

// One row per product line, ready to send to a distributor or open in Excel.
export async function GET(req: Request) {
  const { db } = await requireStaff();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = parseFilters(sp);
  const orders = await loadOrders(db, f);

  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s; // stop Excel treating text as a formula
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = ["Order no", "Date", "Distributor", "Outlet", "Outlet phone", "Address", "Pincode", "GSTIN", "Rep", "Product", "Qty", "PTR", "GST %", "Line value", "Order total", "Status", "Note"];
  const rows = orders.flatMap((o) =>
    o.order_items.map((i) => [
      o.order_no,
      o.order_date,
      o.distributors?.name,
      o.retailers?.name,
      o.retailers?.phone,
      o.retailers?.address,
      o.retailers?.pincode,
      o.retailers?.gstin,
      o.profiles?.name,
      i.product_name,
      i.qty,
      i.ptr,
      i.gst_rate,
      i.line_total,
      o.total,
      o.status,
      o.note,
    ]),
  );
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${f.from}${f.to !== f.from ? "-to-" + f.to : ""}.csv"`,
    },
  });
}
