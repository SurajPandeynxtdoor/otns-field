import "server-only";

import { fetchAll } from "./fetch-all";
import { istDate } from "./format";
import type { supabaseServer } from "./supabase/server";

type DB = Awaited<ReturnType<typeof supabaseServer>>;

export type OrderFilters = { from: string; to: string; status: string; dist: string; rep: string };

export function parseFilters(sp: Record<string, string | undefined>): OrderFilters {
  const d = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : "");
  const today = istDate();
  const from = d(sp.from) || today;
  return { from, to: d(sp.to) || from, status: sp.status ?? "", dist: sp.dist ?? "", rep: sp.rep ?? "" };
}

export type OrderRow = {
  id: string;
  order_no: string;
  order_date: string;
  placed_at: string;
  status: string;
  subtotal: number;
  tax: number;
  total: number;
  note: string | null;
  rep_id: string;
  distributor_id: string | null;
  retailers: { name: string; phone: string; address: string; pincode: string; gstin: string | null } | null;
  profiles: { name: string } | null;
  distributors: { name: string } | null;
  order_items: { product_name: string; qty: number; ptr: number; gst_rate: number; line_total: number }[];
};

/** Orders matching the filters, with outlet, rep, distributor and line items. */
export function loadOrders(db: DB, f: OrderFilters): Promise<OrderRow[]> {
  return fetchAll<OrderRow>((a, b) => {
    let q = db
      .from("orders")
      .select("*, retailers(name, phone, address, pincode, gstin), profiles!orders_rep_id_fkey(name), distributors(name), order_items(product_name, qty, ptr, gst_rate, line_total)")
      .gte("order_date", f.from)
      .lte("order_date", f.to)
      .order("placed_at", { ascending: false });
    if (f.status) q = q.eq("status", f.status);
    if (f.dist) q = q.eq("distributor_id", f.dist);
    if (f.rep) q = q.eq("rep_id", f.rep);
    return q.range(a, b);
  });
}
