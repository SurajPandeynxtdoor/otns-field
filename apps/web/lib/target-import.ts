// Turns an uploaded target sheet into weekly targets. Used by the browser for the preview and
// by the server, which works it out again before saving.
//
// One row per person, week and SKU: Week start, Mobile (or Salesman), SKU (or Product), Target
// cases. A row with no SKU and a Target ₹ is that person's total ₹ target for the week.

import { type Cell, headerMap, key, phone10, text } from "./team-import";
import { weekOf } from "./targets";

export type { Cell };
export type TPerson = { id: string; name: string; phone: string | null };
export type TProduct = { id: string; sku: string; name: string; short_name: string; case_size: number; ptr: number };
export type TExisting = { rep_id: string; week_start: string; product_id: string | null; cases: number | null; value: number | null };
export type TContext = { people: TPerson[]; products: TProduct[]; existing: TExisting[]; defaultWeek: string };
export type TValues = { rep_id: string; week_start: string; product_id: string | null; cases: number | null; value: number | null };
export type TPlanned = { line: number; kind: "new" | "update" | "same" | "error"; label: string; values?: TValues; changes?: string[]; problems?: string[]; warnings?: string[] };
export type TPlan = { rows: TPlanned[]; weeks: string[]; error?: string };

type F = "week" | "phone" | "name" | "sku" | "product" | "cases" | "value";
const ALIASES: Record<F, string[]> = {
  week: ["week start", "week", "week starting", "week of", "week start date", "from", "date"],
  phone: ["mobile", "mobile number", "mobile no", "mobile no.", "phone", "phone number", "salesman mobile", "contact"],
  name: ["salesman", "slaesman", "salesman name", "sales man", "name", "rep", "rep name", "employee name", "salesperson", "sales person"],
  sku: ["sku", "sku code", "product code", "item code", "code"],
  product: ["product", "product name", "item", "item name"],
  cases: ["target (cases)", "target cases", "cases", "target", "target qty", "target qty (cases)", "qty (cases)", "target in cases"],
  value: ["target (₹)", "target ₹", "target (rs)", "target rs", "target value", "value target", "target amount", "total target", "total target (₹)", "target (inr)", "target inr"],
};

const pad = (n: number) => String(n).padStart(2, "0");
function toYmd(v: Cell): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number" && v > 30000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000); // Excel day number
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // Indian order: day/month/year
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${y}-${pad(+m[2])}-${pad(+m[1])}`;
  }
  const d = new Date(s);
  if (s && !isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return null;
}
function num(v: Cell): number | null {
  if (typeof v === "number") return v;
  const s = text(v).replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function planTargetImport(rows: Cell[][], ctx: TContext): TPlan {
  const map = headerMap(rows, ALIASES, (c) => (c.phone !== undefined || c.name !== undefined) && (c.cases !== undefined || c.value !== undefined));
  if (!map) return { rows: [], weeks: [], error: "Couldn't find a header row with Mobile (or Salesman) and Target cases (or Target ₹) columns in the first 10 rows." };
  const col = map.columns;
  const get = (row: Cell[], f: F) => (col[f] === undefined ? null : row[col[f]!]);

  const byPhone = new Map(ctx.people.filter((p) => p.phone).map((p) => [p.phone!, p]));
  const byName = new Map<string, TPerson[]>();
  for (const p of ctx.people) byName.set(key(p.name), [...(byName.get(key(p.name)) ?? []), p]);
  const bySku = new Map(ctx.products.map((p) => [key(p.sku), p]));
  const byProd = new Map<string, TProduct>();
  for (const p of ctx.products) for (const n of [p.name, p.short_name]) byProd.set(key(n), p);
  const existing = new Map(ctx.existing.map((e) => [`${e.rep_id}|${e.week_start}|${e.product_id ?? ""}`, e]));
  const seen = new Map<string, number>();
  const weeks = new Set<string>();

  const out: TPlanned[] = [];
  rows.slice(map.headerIndex + 1).forEach((row, i) => {
    const line = map.headerIndex + i + 2;
    if (!row.some((c) => text(c))) return;
    const problems: string[] = [];
    const warnings: string[] = [];

    // who
    const rawPhone = get(row, "phone");
    const rawName = text(get(row, "name"));
    let person: TPerson | undefined;
    if (text(rawPhone)) {
      const ph = phone10(rawPhone);
      person = ph ? byPhone.get(ph) : undefined;
      if (!person) problems.push(ph ? `no salesman with mobile ${ph} (add him on Team first)` : `mobile "${text(rawPhone)}" isn't a 10-digit number`);
    } else if (rawName) {
      const hits = byName.get(key(rawName)) ?? [];
      if (hits.length === 1) person = hits[0];
      else problems.push(hits.length ? `more than one salesman is called "${rawName}": use the Mobile column` : `no salesman called "${rawName}"`);
    } else problems.push("no Mobile or Salesman");

    // which week
    let week = ctx.defaultWeek;
    if (col.week !== undefined) {
      const ymd = toYmd(get(row, "week"));
      if (!ymd) problems.push(`week "${text(get(row, "week"))}" isn't a date`);
      else {
        week = weekOf(ymd);
        if (week !== ymd) warnings.push(`${ymd} isn't a Monday: counted for the week starting ${week}`);
      }
    }

    // what
    const rawSku = text(get(row, "sku"));
    const rawProd = text(get(row, "product"));
    let product: TProduct | null = null;
    let isTotal = false;
    if (/^(total|all|overall)$/i.test(rawSku) || (!rawSku && /^(total|all|overall)$/i.test(rawProd))) isTotal = true;
    else if (rawSku) {
      product = bySku.get(key(rawSku)) ?? null;
      if (!product) problems.push(`SKU "${rawSku}" isn't in the catalog`);
    } else if (rawProd) {
      product = byProd.get(key(rawProd)) ?? null;
      if (!product) problems.push(`product "${rawProd}" isn't in the catalog`);
    } else isTotal = true;

    let cases: number | null = null;
    let value: number | null = null;
    if (product) {
      cases = num(get(row, "cases"));
      if (cases === null) problems.push("no Target cases");
      else if (Number.isNaN(cases) || cases < 0) problems.push(`target cases "${text(get(row, "cases"))}" isn't a number`);
      else cases = Math.round(cases * 100) / 100;
    } else if (isTotal && !problems.length) {
      value = num(get(row, "value"));
      if (value === null) {
        if (col.value === undefined) problems.push("no SKU (or put TOTAL in SKU and add a Target ₹ column for a ₹ target)");
        else problems.push("no SKU and no Target ₹");
      } else if (Number.isNaN(value) || value < 0) problems.push(`target ₹ "${text(get(row, "value"))}" isn't a number`);
      else value = Math.round(value);
    }

    const label = `${person?.name ?? (rawName || text(rawPhone) || "?")} · ${product ? product.sku : isTotal ? "Total ₹" : rawSku || rawProd}`;
    if (problems.length) return out.push({ line, kind: "error", label, problems, warnings });
    const k = `${person!.id}|${week}|${product?.id ?? ""}`;
    if (seen.has(k)) return out.push({ line, kind: "error", label, problems: [`repeats row ${seen.get(k)} (same person, week and SKU)`], warnings });
    seen.set(k, line);
    weeks.add(week);
    const values: TValues = { rep_id: person!.id, week_start: week, product_id: product?.id ?? null, cases, value };
    const before = existing.get(k);
    const now = product ? `${cases} cases` : `₹${value!.toLocaleString("en-IN")}`;
    if (!before) return out.push({ line, kind: "new", label, values, changes: [`week of ${week}: ${now}`], warnings });
    const was = product ? Number(before.cases) : Number(before.value);
    if (was === (product ? cases : value)) return out.push({ line, kind: "same", label, values, warnings });
    out.push({ line, kind: "update", label, values, changes: [`week of ${week}: ${product ? `${was} → ${cases} cases` : `₹${was.toLocaleString("en-IN")} → ${now}`}`], warnings });
  });
  return { rows: out, weeks: [...weeks].sort() };
}
