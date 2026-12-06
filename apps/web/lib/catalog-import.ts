// Turns rows from an uploaded spreadsheet into catalog changes. Used by the browser (to show the
// preview) and by the server (to check again before saving), so both follow the same rules.

export type Cell = string | number | boolean | null | undefined | object;

export type ExistingProduct = {
  id: string;
  sku: string;
  name: string;
  short_name: string;
  category: string;
  pack_size: string;
  mrp: number;
  ptr: number;
  gst_rate: number;
  case_size: number;
  active: boolean;
  sort: number;
};

export type ProductValues = Omit<ExistingProduct, "id">;

export type PlannedRow = {
  line: number; // row number in the file
  kind: "new" | "update" | "same" | "error";
  id?: string; // existing product, for updates
  values?: ProductValues;
  changes?: string[]; // human-readable, for the preview
  problems?: string[];
  label: string; // how to name the row in messages
};

type Field = "sku" | "name" | "short_name" | "category" | "pack_size" | "mrp" | "gst" | "ptr" | "landing" | "case_size" | "active" | "sort";

// Column headings we understand, lower-cased with extra spaces removed.
const ALIASES: Record<Field, string[]> = {
  sku: ["sku", "sku code", "code", "article code", "item code"],
  name: ["product", "product name", "name", "article description", "description", "item", "item name"],
  short_name: ["short label", "short name", "label"],
  category: ["category", "range", "product range"],
  pack_size: ["pack", "pack size", "size", "net qty", "net quantity", "weight"],
  mrp: ["mrp", "new mrp", "mrp (₹)", "mrp ₹", "mrp rs"],
  gst: ["gst", "gst %", "gst rate", "new gst", "gst%"],
  ptr: ["price to retailer", "price to retailer (ex-gst)", "ptr", "ptr ₹", "ptr (ex-gst)", "ptr (₹)"],
  landing: ["retailer landing", "retailer landing (incl. gst)", "retailer landing price", "landing", "landing price"],
  case_size: ["pcs per case", "case", "case size", "quantity in one cs", "qty per case", "units per case", "pieces per case"],
  active: ["live", "active", "status"],
  sort: ["sort", "order", "display order", "sr.no.", "sr no", "s no"],
};

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Finds the header row (within the first 10 rows) and which column holds each field. */
export function mapColumns(rows: Cell[][]): { headerIndex: number; columns: Partial<Record<Field, number>> } | null {
  let best: { headerIndex: number; columns: Partial<Record<Field, number>>; score: number } | null = null;
  rows.slice(0, 10).forEach((row, i) => {
    const columns: Partial<Record<Field, number>> = {};
    row.forEach((cell, c) => {
      const h = norm(cell);
      for (const f of Object.keys(ALIASES) as Field[]) if (columns[f] === undefined && ALIASES[f].includes(h)) columns[f] = c;
    });
    const score = Object.keys(columns).length;
    if ((columns.name !== undefined || columns.sku !== undefined) && columns.mrp !== undefined && (!best || score > best.score)) best = { headerIndex: i, columns, score };
  });
  return best ? { headerIndex: (best as { headerIndex: number }).headerIndex, columns: (best as { columns: Partial<Record<Field, number>> }).columns } : null;
}

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const nameKey = (s: string) => clean(s).toLowerCase().replace(/^only truth\s+/, "").replace(/\bchilla\b/g, "cheela");
const num = (v: Cell): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  const n = Number(String(v).replace(/[₹,\s]|rs\.?/gi, "").replace(/%$/, ""));
  return Number.isFinite(n) ? n : null;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

function guessPack(name: string): string {
  const m = name.match(/(\d+(?:\.\d+)?)\s?(g|gm|kg|ml|l)\b/i);
  if (!m) return "";
  const unit = m[2].toLowerCase() === "gm" ? "g" : m[2].toLowerCase();
  const kind = /\bjar\b/i.test(name) ? " jar" : /\bpouch\b/i.test(name) ? " pouch" : "";
  return `${m[1]} ${unit}${kind}`;
}
function guessCategory(name: string): string {
  if (/cheela|chilla/i.test(name)) return "Cheela";
  if (/roasted/i.test(name)) return "Roasted Makhana";
  if (/cashew/i.test(name)) return "Cashew";
  if (/makhana/i.test(name)) return "Makhana";
  return "Other";
}
function guessSku(name: string, taken: Set<string>): string {
  const words = name.replace(/^only truth\s+/i, "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const pack = (name.match(/(\d+)\s?(?:g|gm|kg|ml)\b/i) ?? [])[1] ?? "";
  const letters = words.filter((w) => !/^\d/.test(w)).map((w) => w[0].toUpperCase()).join("").slice(0, 5) || "SKU";
  let sku = `${letters}-${pack || "X"}`;
  for (let i = 2; taken.has(sku); i++) sku = `${letters}-${pack || "X"}-${i}`;
  return sku;
}
const shortFrom = (name: string) =>
  name
    .replace(/^only truth\s+/i, "")
    .replace(/\b(roasted makhana|makhana|cheela|chilla)\b/gi, "")
    .replace(/\d+(\.\d+)?\s?(g|gm|kg|ml)\b/gi, "")
    .replace(/\b(jar|pouch|pack)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20) || name.slice(0, 20);

const FIELD_LABEL: Partial<Record<keyof ProductValues, string>> = {
  name: "name",
  short_name: "label",
  category: "range",
  pack_size: "pack",
  mrp: "MRP",
  ptr: "PTR",
  gst_rate: "GST",
  case_size: "case",
  active: "live",
};

/** Works out, row by row, what an import would do. Nothing is saved here. */
export function planImport(rows: Cell[][], existing: ExistingProduct[]): { rows: PlannedRow[]; error?: string } {
  const map = mapColumns(rows);
  if (!map) return { rows: [], error: "Couldn't find a header row with a product name (or SKU) column and an MRP column in the first 10 rows." };
  const { headerIndex, columns: col } = map;
  const bySku = new Map(existing.map((p) => [p.sku.toUpperCase(), p]));
  const byName = new Map(existing.map((p) => [nameKey(p.name), p]));
  const takenSkus = new Set(existing.map((p) => p.sku.toUpperCase()));
  const seen = new Set<string>();
  const get = (row: Cell[], f: Field) => (col[f] === undefined ? undefined : row[col[f]!]);
  const out: PlannedRow[] = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const line = headerIndex + i + 2;
    const rawName = clean(get(row, "name"));
    const rawSku = clean(get(row, "sku")).toUpperCase();
    if (!rawName && !rawSku) return; // blank row
    const problems: string[] = [];
    const skuMatch = rawSku ? bySku.get(rawSku) : undefined;
    const match = skuMatch || (rawName ? byName.get(nameKey(rawName)) : undefined);
    const base: Partial<ExistingProduct> = match ?? {};
    // matched by name: keep the catalog's spelling; matched by SKU: the file's name wins
    const name = match && !skuMatch ? match.name : rawName ? rawName.replace(/^only truth\s+/i, "") : base.name ?? "";
    const label = name || rawSku || `row ${line}`;

    let gst = num(get(row, "gst") as Cell);
    if (gst !== null && gst > 0 && gst <= 1) gst = r2(gst * 100); // 0.05 → 5
    const gstRate = gst ?? base.gst_rate ?? 5;
    const mrp = num(get(row, "mrp") as Cell) ?? base.mrp ?? null;
    let ptr = num(get(row, "ptr") as Cell);
    const landing = num(get(row, "landing") as Cell);
    if (ptr === null && landing !== null) ptr = r2(landing / (1 + gstRate / 100));
    if (ptr === null) ptr = base.ptr ?? null;
    const caseRaw = num(get(row, "case_size") as Cell);
    const activeRaw = get(row, "active");
    const active =
      activeRaw === undefined || activeRaw === null || activeRaw === ""
        ? base.active ?? true
        : typeof activeRaw === "boolean"
          ? activeRaw
          : !/^(no|n|false|0|off|inactive|hidden)$/i.test(clean(activeRaw));

    const sku = rawSku || base.sku || guessSku(name, takenSkus);
    const values: ProductValues = {
      sku,
      name,
      short_name: clean(get(row, "short_name")) || base.short_name || shortFrom(name),
      category: clean(get(row, "category")) || base.category || guessCategory(name),
      pack_size: clean(get(row, "pack_size")) || base.pack_size || guessPack(name),
      mrp: mrp ?? 0,
      ptr: ptr ?? 0,
      gst_rate: gstRate,
      case_size: caseRaw !== null ? Math.round(caseRaw) : base.case_size ?? 1,
      active,
      sort: num(get(row, "sort") as Cell) !== null ? Math.round(num(get(row, "sort") as Cell)!) : base.sort ?? 100 + i,
    };

    if (!values.name) problems.push("no product name");
    if (!values.pack_size) problems.push("no pack size (add a Pack column, or put the weight in the name)");
    if (mrp === null || !(values.mrp > 0)) problems.push("MRP missing or not a number");
    if (ptr === null || !(values.ptr > 0)) problems.push("no price to retailer (add a PTR or Retailer landing column)");
    if (!(values.gst_rate >= 0 && values.gst_rate <= 40)) problems.push("GST must be 0–40%");
    if (!(values.case_size >= 1)) problems.push("pieces per case must be at least 1");
    if (values.mrp > 0 && values.ptr * (1 + values.gst_rate / 100) > values.mrp + 0.01) problems.push("price to retailer plus GST is above MRP");
    if (seen.has(values.sku)) problems.push(`SKU ${values.sku} appears twice in the file`);
    seen.add(values.sku);
    if (!match && bySku.has(values.sku)) problems.push(`SKU ${values.sku} already belongs to "${bySku.get(values.sku)!.name}"`);

    if (problems.length) return out.push({ line, kind: "error", problems, label });
    if (!match) {
      takenSkus.add(values.sku);
      return out.push({ line, kind: "new", values, label, changes: rawSku ? [] : [`SKU made up as ${values.sku}`] });
    }
    const changes: string[] = [];
    for (const k of Object.keys(FIELD_LABEL) as (keyof ProductValues)[]) {
      const a = match[k];
      const b = values[k];
      const differs = typeof a === "number" ? Math.abs(Number(a) - Number(b)) > 0.004 : a !== b;
      if (differs) changes.push(`${FIELD_LABEL[k]}: ${typeof a === "boolean" ? (a ? "yes" : "no") : a} → ${typeof b === "boolean" ? (b ? "yes" : "no") : b}`);
    }
    values.sku = match.sku; // keep the existing SKU when matched by name
    out.push({ line, kind: changes.length ? "update" : "same", id: match.id, values, changes, label });
  });
  return { rows: out };
}

/** Reads a CSV file's text into rows (handles quotes, commas and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
