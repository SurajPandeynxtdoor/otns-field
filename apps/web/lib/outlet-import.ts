// Turns rows from an uploaded outlet list into outlet, route (beat) and distributor changes.
// Used by the browser for the preview and by the server, which works it out again before saving.

import { type Cell, parseCsv } from "./catalog-import";

export { parseCsv };
export type { Cell };

export type ExistingOutlet = { id: string; outlet_code: string | null; name: string; phone: string | null; beat_id: string; distributor_id: string | null; area: string | null; zone: string | null; gstin: string | null; status: string };
export type ExistingBeat = { id: string; name: string; rep_id: string | null };
export type ExistingRep = { id: string; name: string };
export type ExistingDistributor = { id: string; name: string; code: string | null };
export type Context = { outlets: ExistingOutlet[]; beats: ExistingBeat[]; reps: ExistingRep[]; distributors: ExistingDistributor[] };

export type OutletValues = {
  outlet_code: string;
  name: string;
  area: string | null;
  zone: string | null;
  phone: string | null;
  gstin: string | null;
  owner_name?: string | null;
  address?: string | null;
  pincode?: string | null;
  outlet_type?: string;
  route: string; // beat name
  distKey: string | null; // key into the distributor list
};

export type PlannedOutlet = {
  line: number;
  kind: "new" | "update" | "same" | "error";
  id?: string;
  values?: OutletValues;
  changes?: string[];
  problems?: string[];
  warnings?: string[];
  label: string;
};

export type PlannedDistributor = { key: string; id?: string; code: string | null; name: string };
export type PlannedBeat = { name: string; id?: string; repId: string | null; repName: string | null; assignRep?: boolean };

export type OutletPlan = {
  rows: PlannedOutlet[];
  distributors: PlannedDistributor[]; // every distributor the file uses; id set for existing ones
  beats: PlannedBeat[]; // every route the file uses; id set for existing ones
  unknownSalesmen: string[];
  error?: string;
};

type Field = "area" | "zone" | "dist_code" | "dist_name" | "outlet_code" | "outlet_name" | "route" | "salesman" | "phone" | "gst" | "owner" | "address" | "pincode" | "type";

const ALIASES: Record<Field, string[]> = {
  area: ["area", "city", "town", "location"],
  zone: ["zone", "region", "territory"],
  dist_code: ["distcode", "dist code", "distributor code", "db code", "dist. code"],
  dist_name: ["distname", "dist name", "distributor", "distributor name", "db name", "dist. name"],
  outlet_code: ["outlet code", "outletcode", "retailer code", "outlet id", "uid", "outlet uid", "customer code"],
  outlet_name: ["outlet name", "retailer name", "shop name", "store name", "outlet", "retailer", "party name", "customer name"],
  route: ["route", "beat", "route name", "beat name"],
  salesman: ["salesman", "slaesman", "sales man", "salesman name", "sales rep", "rep", "rep name", "dsr", "salesperson", "sales person", "so"],
  phone: ["mobile number", "mobile", "mobile no", "mobile no.", "phone", "phone number", "contact", "contact number", "mob"],
  gst: ["gst", "gstin", "gst no", "gst no.", "gst number", "gstin no"],
  owner: ["owner", "owner name", "contact person", "proprietor"],
  address: ["address", "outlet address", "shop address"],
  pincode: ["pincode", "pin", "pin code", "postal code"],
  type: ["outlet type", "type", "channel", "category"],
};

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const clean = (s: unknown) => (s === null || s === undefined ? "" : String(s).replace(/\s+/g, " ").trim());
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function mapColumns(rows: Cell[][]) {
  let best: { headerIndex: number; columns: Partial<Record<Field, number>>; score: number } | null = null;
  rows.slice(0, 10).forEach((row, i) => {
    const columns: Partial<Record<Field, number>> = {};
    row.forEach((cell, c) => {
      const h = norm(cell);
      for (const f of Object.keys(ALIASES) as Field[]) if (columns[f] === undefined && ALIASES[f].includes(h)) columns[f] = c;
    });
    const score = Object.keys(columns).length;
    if ((columns.outlet_code !== undefined || columns.outlet_name !== undefined) && columns.route !== undefined && (!best || score > best.score)) best = { headerIndex: i, columns, score };
  });
  return best as { headerIndex: number; columns: Partial<Record<Field, number>> } | null;
}

/** 10-digit Indian mobile from 9876543210, +91 98765 43210, 919876543210 or 098765… ; null if not one. */
function phone10(v: Cell): string | null {
  let d = clean(typeof v === "number" ? Math.round(v).toString() : v).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
const cellText = (v: Cell) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(v)) : clean(v));

/** Works out what an import would do. Nothing is saved here. */
export function planOutletImport(rows: Cell[][], ctx: Context): OutletPlan {
  const empty: OutletPlan = { rows: [], distributors: [], beats: [], unknownSalesmen: [] };
  const map = mapColumns(rows);
  if (!map) return { ...empty, error: "Couldn't find a header row with an Outlet code (or Outlet name) column and a Route column in the first 10 rows." };
  const { headerIndex, columns: col } = map;
  const get = (row: Cell[], f: Field) => (col[f] === undefined ? undefined : row[col[f]!]);

  const outletByCode = new Map(ctx.outlets.filter((o) => o.outlet_code).map((o) => [o.outlet_code!.toUpperCase(), o]));
  const phoneOwner = new Map(ctx.outlets.filter((o) => o.phone && o.status !== "rejected").map((o) => [o.phone!, o.id]));
  const repByName = new Map(ctx.reps.map((r) => [key(r.name), r]));
  const beatByName = new Map(ctx.beats.map((b) => [key(b.name), b]));
  const distByCode = new Map(ctx.distributors.filter((d) => d.code).map((d) => [d.code!.toUpperCase(), d]));
  const distByName = new Map(ctx.distributors.map((d) => [key(d.name), d]));

  const dists = new Map<string, PlannedDistributor>();
  const beats = new Map<string, PlannedBeat>();
  const unknownSalesmen = new Set<string>();
  const seenCodes = new Set<string>();
  const seenPhones = new Map<string, number>();
  const out: PlannedOutlet[] = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const line = headerIndex + i + 2;
    const code = cellText(get(row, "outlet_code") as Cell).toUpperCase();
    const givenName = clean(get(row, "outlet_name"));
    if (!code && !givenName) return; // blank row
    const problems: string[] = [];
    const warnings: string[] = [];
    const label = givenName || code || `row ${line}`;

    // route → beat, salesman → rep
    const route = clean(get(row, "route"));
    const salesman = clean(get(row, "salesman"));
    const rep = salesman ? repByName.get(key(salesman)) : undefined;
    if (salesman && !rep) unknownSalesmen.add(salesman);
    if (!route) problems.push("no Route");
    else if (!beats.has(key(route))) {
      const b = beatByName.get(key(route));
      if (b) beats.set(key(route), { name: b.name, id: b.id, repId: b.rep_id ?? rep?.id ?? null, repName: ctx.reps.find((r) => r.id === (b.rep_id ?? rep?.id))?.name ?? null, assignRep: !b.rep_id && !!rep });
      else beats.set(key(route), { name: route, repId: rep?.id ?? null, repName: rep?.name ?? null });
    }
    const beat = route ? beats.get(key(route)) : undefined;
    if (beat && rep && beat.repId && beat.repId !== rep.id) warnings.push(`route ${beat.name} already belongs to ${beat.repName}; ${rep.name} not changed`);
    if (beat && !beat.repId && !beat.assignRep) warnings.push(salesman && !rep ? `salesman "${salesman}" isn't a rep yet` : "route has no rep yet");

    // distributor
    const dCode = cellText(get(row, "dist_code") as Cell).toUpperCase();
    const dName = clean(get(row, "dist_name"));
    let distKey: string | null = null;
    if (dCode || dName) {
      const found = (dCode && distByCode.get(dCode)) || (dName ? distByName.get(key(dName)) : undefined);
      distKey = dCode ? `code:${dCode}` : `name:${key(dName)}`;
      if (!dists.has(distKey)) dists.set(distKey, found ? { key: distKey, id: found.id, code: found.code ?? (dCode || null), name: found.name } : { key: distKey, code: dCode || null, name: dName || `Distributor ${dCode}` });
    }

    // phone and GST: bad values are dropped with a warning, the outlet is still imported
    const rawPhone = get(row, "phone");
    let phone = phone10(rawPhone as Cell);
    if (clean(rawPhone) && !phone) warnings.push(`mobile "${clean(rawPhone)}" isn't a valid 10-digit number, left blank`);
    const existing = code ? outletByCode.get(code) : undefined;
    if (phone) {
      const owner = phoneOwner.get(phone);
      if ((owner && owner !== existing?.id) || seenPhones.has(phone)) {
        warnings.push(`mobile ${phone} is already used by another outlet, left blank`);
        phone = null;
      } else seenPhones.set(phone, line);
    }
    const rawGst = clean(get(row, "gst")).toUpperCase().replace(/\s/g, "");
    let gstin: string | null = rawGst || null;
    if (gstin && !GSTIN.test(gstin)) {
      warnings.push(`GST "${rawGst}" isn't a valid GSTIN, left blank`);
      gstin = null;
    }

    if (code && seenCodes.has(code)) problems.push(`outlet code ${code} appears twice in the file`);
    if (code) seenCodes.add(code);
    if (!code) problems.push("no Outlet code");

    const pin = cellText(get(row, "pincode") as Cell);
    const values: OutletValues = {
      outlet_code: code,
      name: givenName || existing?.name || code,
      area: clean(get(row, "area")) || null,
      zone: clean(get(row, "zone")).replace(/\s*\.$/, "") || null,
      // an update never wipes a saved mobile or GST because the file's is blank or invalid
      phone: phone ?? existing?.phone ?? null,
      gstin: gstin ?? existing?.gstin ?? null,
      route,
      distKey,
      ...(col.owner !== undefined ? { owner_name: clean(get(row, "owner")) || null } : {}),
      ...(col.address !== undefined ? { address: clean(get(row, "address")) || null } : {}),
      ...(col.pincode !== undefined ? { pincode: /^[1-9]\d{5}$/.test(pin) ? pin : null } : {}),
      ...(col.type !== undefined && clean(get(row, "type")) ? { outlet_type: clean(get(row, "type")) } : {}),
    };
    if (col.pincode !== undefined && pin && !values.pincode) warnings.push(`pincode "${pin}" isn't 6 digits, left blank`);

    if (problems.length) return out.push({ line, kind: "error", problems, warnings, label });
    if (!existing) return out.push({ line, kind: "new", values, warnings, label });

    const changes: string[] = [];
    const cmp = (f: keyof ExistingOutlet & keyof OutletValues, nice: string) => {
      const a = existing[f] ?? null;
      const b = values[f] ?? null;
      if (a !== b) changes.push(`${nice}: ${a ?? "—"} → ${b ?? "—"}`);
    };
    cmp("name", "name");
    cmp("area", "area");
    cmp("zone", "zone");
    cmp("phone", "mobile");
    cmp("gstin", "GST");
    if (!beat?.id || beat.id !== existing.beat_id) changes.push(`route → ${route}`);
    const dist = distKey ? dists.get(distKey) : undefined;
    if (dist && (!dist.id || dist.id !== existing.distributor_id)) changes.push(`distributor → ${dist.name}`);
    out.push({ line, kind: changes.length ? "update" : "same", id: existing.id, values, changes, warnings, label });
  });

  return { rows: out, distributors: [...dists.values()], beats: [...beats.values()], unknownSalesmen: [...unknownSalesmen] };
}
