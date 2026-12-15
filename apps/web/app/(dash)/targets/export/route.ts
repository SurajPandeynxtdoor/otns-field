import { requireStaff } from "@/lib/auth";
import { weekOf } from "@/lib/targets";

// Targets of one week as a CSV in the upload format (Week start, Salesman, Mobile, SKU, Product,
// Target cases, Target ₹). ?template=1: every active salesman × every active SKU with blank
// targets, plus a TOTAL row each, ready to fill in.
export async function GET(req: Request) {
  const { db } = await requireStaff();
  const sp = new URL(req.url).searchParams;
  const week = weekOf(/^\d{4}-\d{2}-\d{2}$/.test(sp.get("week") ?? "") ? sp.get("week")! : undefined);
  const template = sp.get("template") === "1";
  const [people, products, targets] = await Promise.all([
    db.from("profiles").select("id, name, phone, active").eq("role", "rep").order("name"),
    db.from("products").select("id, sku, short_name, active, sort").order("sort"),
    db.from("targets").select("rep_id, product_id, cases, value").eq("week_start", week),
  ]);
  const head = ["Week start", "Salesman", "Mobile", "SKU", "Product", "Target cases", "Target ₹"];
  const body: unknown[][] = [];
  const t = targets.data ?? [];
  for (const p of people.data ?? []) {
    const mine = t.filter((x) => x.rep_id === p.id);
    if (!template && !mine.length) continue;
    if (template && !p.active) continue;
    for (const pr of products.data ?? []) {
      const x = mine.find((m) => m.product_id === pr.id);
      if (template ? !pr.active && !x : !x) continue;
      body.push([week, p.name, p.phone, pr.sku, pr.short_name, x?.cases ?? "", ""]);
    }
    const tot = mine.find((m) => m.product_id === null);
    if (template || tot) body.push([week, p.name, p.phone, "TOTAL", "Total ₹ target", "", tot?.value ?? ""]);
  }
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "﻿" + [head, ...body].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="targets-${template ? "template-" : ""}${week}.csv"` },
  });
}
