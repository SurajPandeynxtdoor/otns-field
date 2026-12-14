// Turns uploaded distributor and salesman lists into changes. Used by the browser for the
// preview and by the server, which works it out again before saving.

import { type Cell, parseCsv } from "./catalog-import";

export { parseCsv };
export type { Cell };

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const clean = (s: unknown) => (s === null || s === undefined ? "" : String(s).replace(/\s+/g, " ").trim());
export const text = (v: Cell) => (typeof v === "number" ? String(v) : clean(v));
export const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function phone10(v: Cell): string | null {
  let d = text(v).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
const yesNo = (v: Cell): boolean | null => {
  const s = text(v).toLowerCase();
  if (!s) return null;
  if (typeof v === "boolean") return v;
  return !/^(no|n|false|0|off|inactive|left|disabled)$/.test(s);
};

export function headerMap<F extends string>(rows: Cell[][], aliases: Record<F, string[]>, needs: (c: Partial<Record<F, number>>) => boolean) {
  let best: { headerIndex: number; columns: Partial<Record<F, number>>; score: number } | null = null;
  rows.slice(0, 10).forEach((row, i) => {
    const columns: Partial<Record<F, number>> = {};
    row.forEach((cell, c) => {
      const h = norm(cell);
      for (const f of Object.keys(aliases) as F[]) if (columns[f] === undefined && aliases[f].includes(h)) columns[f] = c;
    });
    const score = Object.keys(columns).length;
    if (needs(columns) && (!best || score > best.score)) best = { headerIndex: i, columns, score };
  });
  return best as { headerIndex: number; columns: Partial<Record<F, number>> } | null;
}

export type Kind = "new" | "update" | "same" | "error";
export type Planned<V> = { line: number; kind: Kind; id?: string; values?: V; changes?: string[]; problems?: string[]; warnings?: string[]; label: string };

/* ---------------- distributors ---------------- */

export type ExistingDistributor = { id: string; name: string; code: string | null; city: string | null; phone: string | null; gstin: string | null; active: boolean };
export type DistributorValues = { name: string; code: string | null; city: string | null; phone: string | null; gstin: string | null; active: boolean };

type DField = "code" | "name" | "city" | "phone" | "gstin" | "active";
const D_ALIASES: Record<DField, string[]> = {
  code: ["distcode", "dist code", "distributor code", "code", "db code", "dist. code"],
  name: ["distname", "dist name", "distributor", "distributor name", "name", "db name", "dist. name", "firm name"],
  city: ["city", "area", "town", "location", "zone", "region"],
  phone: ["phone", "mobile", "mobile number", "mobile no", "contact", "contact number", "phone number"],
  gstin: ["gst", "gstin", "gst no", "gst number", "gstin no"],
  active: ["active", "status", "live"],
};

export function planDistributorImport(rows: Cell[][], existing: ExistingDistributor[]): { rows: Planned<DistributorValues>[]; error?: string } {
  const map = headerMap(rows, D_ALIASES, (c) => c.name !== undefined || c.code !== undefined);
  if (!map) return { rows: [], error: "Couldn't find a header row with a DistName (or DistCode) column in the first 10 rows." };
  const { headerIndex, columns: col } = map;
  const get = (row: Cell[], f: DField) => (col[f] === undefined ? undefined : row[col[f]!]);
  const byCode = new Map(existing.filter((d) => d.code).map((d) => [d.code!.toUpperCase(), d]));
  const byName = new Map(existing.map((d) => [key(d.name), d]));
  const seen = new Set<string>();
  const out: Planned<DistributorValues>[] = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const line = headerIndex + i + 2;
    const code = text(get(row, "code") as Cell).toUpperCase();
    const name = clean(get(row, "name"));
    if (!code && !name) return;
    const label = name || code;
    const problems: string[] = [];
    const warnings: string[] = [];
    const match = (code && byCode.get(code)) || (name ? byName.get(key(name)) : undefined);
    const rawPhone = text(get(row, "phone") as Cell);
    const phone = phone10(rawPhone);
    if (rawPhone && !phone) warnings.push(`phone "${rawPhone}" isn't a valid 10-digit mobile, left blank`);
    const rawGst = clean(get(row, "gstin")).toUpperCase().replace(/\s/g, "");
    const gst = rawGst && GSTIN.test(rawGst) ? rawGst : null;
    if (rawGst && !gst) warnings.push(`GST "${rawGst}" isn't a valid GSTIN, left blank`);
    const values: DistributorValues = {
      name: name || match?.name || "",
      code: code || match?.code || null,
      city: clean(get(row, "city")).replace(/\s*\.$/, "") || match?.city || null,
      phone: phone ?? match?.phone ?? null,
      gstin: gst ?? match?.gstin ?? null,
      active: yesNo(get(row, "active") as Cell) ?? match?.active ?? true,
    };
    if (!values.name) problems.push("no distributor name");
    const k = values.code ? `c:${values.code}` : `n:${key(values.name)}`;
    if (seen.has(k)) problems.push("appears twice in the file");
    seen.add(k);
    if (!match && values.code && byCode.has(values.code)) problems.push(`code ${values.code} already belongs to ${byCode.get(values.code)!.name}`);
    if (problems.length) return out.push({ line, kind: "error", problems, warnings, label });
    if (!match) return out.push({ line, kind: "new", values, warnings, label });
    const changes: string[] = [];
    for (const [f, nice] of [["name", "name"], ["code", "code"], ["city", "area"], ["phone", "phone"], ["gstin", "GST"], ["active", "active"]] as const) {
      if ((match[f] ?? null) !== (values[f] ?? null)) changes.push(`${nice}: ${match[f] ?? "—"} → ${values[f] ?? "—"}`);
    }
    out.push({ line, kind: changes.length ? "update" : "same", id: match.id, values, changes, warnings, label });
  });
  return { rows: out };
}

/* ---------------- salesmen (reps) ---------------- */

export type Tier = "rep" | "sales_manager" | "regional_manager";
export const TIER_NAME: Record<Tier, string> = { rep: "sales rep", sales_manager: "sales manager", regional_manager: "regional manager" };
const RANK: Record<Tier, number> = { rep: 0, sales_manager: 1, regional_manager: 2 };
export type ExistingRep = { id: string; name: string; phone: string | null; role: string; distributor_id: string | null; active: boolean; tier?: string | null; reports_to?: string | null };
const tierOf = (p?: ExistingRep): Tier => (p?.tier === "sales_manager" || p?.tier === "regional_manager" ? p.tier : "rep");

/** Level column: yes/no (is he a sales manager?) or a name of the level. Anything else is ignored with a warning. */
function parseTier(v: Cell, warnings: string[]): Tier | null {
  if (typeof v === "boolean") return v ? "sales_manager" : "rep";
  const s = text(v).toLowerCase().trim();
  if (!s) return null;
  if (/^(yes|y|true|1)$/.test(s)) return "sales_manager";
  if (/^(no|n|false|0)$/.test(s)) return "rep";
  if (/regional|zonal|^rm$|^rsm$|^zsm$|^zm$/.test(s)) return "regional_manager";
  if (/sales manager|^sm$|^asm$|area|team lead|^tl$|manager/.test(s)) return "sales_manager";
  if (/rep|salesman|sales man|executive|^se$|^dsr$|^so$|officer/.test(s)) return "rep";
  warnings.push(`level "${text(v)}" not understood (use sales rep, sales manager or regional manager), ignored`);
  return null;
}
export type ExistingBeat = { id: string; name: string; rep_id: string | null };
export type RepContext = { people: ExistingRep[]; distributors: ExistingDistributor[]; beats: ExistingBeat[] };
export type RepValues = {
  name: string;
  phone: string;
  pin: string | null; // null: keep (existing) or generate (new)
  active: boolean;
  distKey: string | null;
  routes: string[];
  tier: Tier | null; // level; null: keep as is
  reportsTo: string | null; // mobile of the person he reports to; "" = nobody; null: keep as is
  sameAs?: number; // extra row for a salesman already listed on this row: only adds a distributor's routes
};
export type PlannedDist = { key: string; id?: string; code: string | null; name: string };
export type PlannedRoute = { name: string; id?: string; fromRep: string | null; toLine: number; distKey: string | null };
export type RepPlan = { rows: Planned<RepValues>[]; distributors: PlannedDist[]; routes: PlannedRoute[]; promote: { phone: string; tier: Tier }[]; error?: string };

type RField = "name" | "phone" | "pin" | "dist_code" | "dist_name" | "route" | "active" | "tier" | "reports_to";
const R_ALIASES: Record<RField, string[]> = {
  name: ["salesman", "slaesman", "salesman name", "sales man", "name", "rep", "rep name", "employee name", "dsr", "salesperson", "sales person"],
  phone: ["mobile", "mobile number", "mobile no", "mobile no.", "phone", "phone number", "contact", "contact number", "salesman mobile"],
  pin: ["pin", "login pin", "password"],
  dist_code: ["distcode", "dist code", "distributor code", "db code", "dist. code"],
  dist_name: ["distname", "dist name", "distributor", "distributor name", "db name", "dist. name"],
  route: ["route", "routes", "beat", "beats", "route name"],
  active: ["active", "status", "can sign in"],
  tier: ["level", "tier", "designation", "position", "is sales manager", "sales manager?", "is team lead", "team lead?", "is manager", "manager?"],
  reports_to: ["reports to", "reporting to", "reporting manager", "sales manager", "team lead", "manager", "manager mobile", "sales manager mobile", "asm", "asm mobile", "tl mobile", "team lead mobile"],
};

export function planRepImport(rows: Cell[][], ctx: RepContext): RepPlan {
  const map = headerMap(rows, R_ALIASES, (c) => c.name !== undefined && c.phone !== undefined);
  if (!map) return { rows: [], distributors: [], routes: [], promote: [], error: "Couldn't find a header row with Salesman (name) and Mobile columns in the first 10 rows." };
  const { headerIndex, columns: col } = map;
  const get = (row: Cell[], f: RField) => (col[f] === undefined ? undefined : row[col[f]!]);
  const byPhone = new Map(ctx.people.filter((p) => p.phone).map((p) => [p.phone!, p]));
  const distByCode = new Map(ctx.distributors.filter((d) => d.code).map((d) => [d.code!.toUpperCase(), d]));
  const distByName = new Map(ctx.distributors.map((d) => [key(d.name), d]));
  const beatByName = new Map(ctx.beats.map((b) => [key(b.name), b]));
  const repName = new Map(ctx.people.map((p) => [p.id, p.name]));
  const dists = new Map<string, PlannedDist>();
  const routes = new Map<string, PlannedRoute>();
  const firstRow = new Map<string, { line: number; name: string; ok: boolean }>(); // mobile → first row
  const reportsRaw = new Map<number, string>(); // row → what the Reports to column says
  const out: Planned<RepValues>[] = [];

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const line = headerIndex + i + 2;
    const name = clean(get(row, "name"));
    const rawPhone = text(get(row, "phone") as Cell);
    if (!name && !rawPhone) return;
    const label = name || rawPhone;
    const problems: string[] = [];
    const warnings: string[] = [];
    const phone = phone10(rawPhone);
    if (!name) problems.push("no name");
    if (!phone) problems.push(rawPhone ? `mobile "${rawPhone}" isn't a valid 10-digit number (it's their login)` : "no mobile number (it's their login)");
    // The same salesman on several rows = one row per distributor (town) he works for.
    const first = phone ? firstRow.get(phone) : undefined;
    if (first && !first.ok) problems.push(`row ${first.line} for this mobile has problems; fix that row first`);
    const match = phone ? byPhone.get(phone) : undefined;
    if (match && match.role !== "rep") problems.push(`mobile ${phone} belongs to a dashboard account (${match.name})`);

    const rawPin = text(get(row, "pin") as Cell);
    const pin = /^\d{6}$/.test(rawPin) ? rawPin : null;
    if (rawPin && !pin) problems.push("PIN must be exactly 6 digits");

    const dCode = text(get(row, "dist_code") as Cell).toUpperCase();
    const dName = clean(get(row, "dist_name"));
    let distKey: string | null = null;
    if (dCode || dName) {
      const found = (dCode && distByCode.get(dCode)) || (dName ? distByName.get(key(dName)) : undefined);
      distKey = dCode ? `code:${dCode}` : `name:${key(dName)}`;
      if (!dists.has(distKey)) {
        if (found) dists.set(distKey, { key: distKey, id: found.id, code: found.code, name: found.name });
        else if (dName) dists.set(distKey, { key: distKey, code: dCode || null, name: dName });
        else {
          warnings.push(`distributor code ${dCode} not found and no DistName given, left unset`);
          distKey = null;
        }
      }
    }

    const routeNames = clean(get(row, "route"))
      .split(/[;|,]/)
      .map((r) => r.trim())
      .filter(Boolean);
    for (const r of routeNames) {
      const k = key(r);
      if (routes.has(k)) {
        if (routes.get(k)!.toLine !== (first ? first.line : line)) warnings.push(`route ${r} is also given to the salesman on row ${routes.get(k)!.toLine}; that row wins`);
        continue;
      }
      const b = beatByName.get(k);
      routes.set(k, { name: b?.name ?? r, id: b?.id, fromRep: b?.rep_id && b.rep_id !== match?.id ? repName.get(b.rep_id) ?? "another rep" : null, toLine: first ? first.line : line, distKey });
      if (b?.rep_id && b.rep_id !== match?.id) warnings.push(`route ${b.name} moves from ${repName.get(b.rep_id) ?? "another rep"}`);
    }

    const rawReports = text(get(row, "reports_to") as Cell);
    if (rawReports) reportsRaw.set(line, rawReports);
    const values: RepValues = { name, phone: phone ?? "", pin, active: yesNo(get(row, "active") as Cell) ?? match?.active ?? true, distKey, routes: routeNames, tier: parseTier(get(row, "tier") as Cell, warnings), reportsTo: null };
    if (phone && !first) firstRow.set(phone, { line, name, ok: !problems.length });
    if (problems.length) return out.push({ line, kind: "error", problems, warnings, label });
    if (first) {
      // extra distributor row: name, PIN and on/off come from the first row
      if (name && key(name) !== key(first.name)) warnings.push(`name differs from row ${first.line}; "${first.name}" is used`);
      if (pin) warnings.push(`PIN ignored here; set it on row ${first.line}`);
      const dist = distKey ? dists.get(distKey) : undefined;
      const mine = routeNames.filter((r) => {
        const b = beatByName.get(key(r));
        return routes.get(key(r))?.toLine === first.line && (!b || !match || b.rep_id !== match.id);
      });
      if (!routeNames.length) warnings.push("no Route given, so this row adds nothing");
      const changes = routeNames.length ? [`${dist ? dist.name : "no distributor"}: routes ${routeNames.join(", ")}${mine.length ? "" : " (already his)"}`] : [];
      return out.push({ line, kind: mine.length || (routeNames.length && dist) ? "update" : "same", id: match?.id, values: { ...values, name: first.name, sameAs: first.line }, changes, warnings, label: `${first.name} (more)` });
    }
    if (!match) return out.push({ line, kind: "new", values, warnings, changes: [pin ? "PIN from file" : "PIN will be generated", ...(values.tier && values.tier !== "rep" ? [TIER_NAME[values.tier]] : [])], label });
    const changes: string[] = [];
    if (match.name !== name) changes.push(`name: ${match.name} → ${name}`);
    if (match.active !== values.active) changes.push(values.active ? "switched on" : "switched off");
    if (values.tier !== null && values.tier !== tierOf(match)) changes.push(`level: ${TIER_NAME[tierOf(match)]} → ${TIER_NAME[values.tier]}`);
    if (pin) changes.push("new PIN");
    const dist = distKey ? dists.get(distKey) : undefined;
    if (dist && dist.id !== match.distributor_id) changes.push(`distributor → ${dist.name}`);
    const myRoutes = routeNames.filter((r) => routes.get(key(r))?.toLine === line && beatByName.get(key(r))?.rep_id !== match.id);
    if (myRoutes.length) changes.push(`routes: + ${myRoutes.join(", ")}`);
    out.push({ line, kind: changes.length ? "update" : "same", id: match.id, values, changes, warnings, label });
  });

  // "Reports to": a sales manager's mobile (or name), from this file or already on the team.
  const fileByPhone = new Map(out.filter((r) => r.values && !r.values.sameAs).map((r) => [r.values!.phone, r]));
  const repsByName = new Map<string, { phone: string; name: string }[]>();
  const addName = (n: string, p: string) => repsByName.set(key(n), [...(repsByName.get(key(n)) ?? []).filter((x) => x.phone !== p), { phone: p, name: n }]);
  for (const p of ctx.people) if (p.role === "rep" && p.phone) addName(p.name, p.phone);
  for (const r of fileByPhone.values()) addName(r.values!.name, r.values!.phone);
  const promote = new Map<string, Tier>();
  const tierNow = (phone: string): Tier => promote.get(phone) ?? fileByPhone.get(phone)?.values?.tier ?? tierOf(byPhone.get(phone));
  for (const r of out) {
    const raw = reportsRaw.get(r.line);
    if (!raw || !r.values || r.values.sameAs) continue;
    if (/^(yes|y|true|no|n|false)$/i.test(raw)) {
      // a yes/no in a "Sales manager" column means "is he a sales manager?"
      const yes = /^(yes|y|true)$/i.test(raw);
      if (r.values.tier === null) {
        r.values.tier = yes ? "sales_manager" : "rep";
        const cur = tierOf(byPhone.get(r.values.phone));
        if (r.kind === "new" && yes) r.changes = [...(r.changes ?? []), "sales manager"];
        else if (r.kind !== "error" && r.kind !== "new" && cur !== r.values.tier) {
          r.changes = [...(r.changes ?? []), `level: ${TIER_NAME[cur]} → ${TIER_NAME[r.values.tier]}`];
          if (r.kind === "same") r.kind = "update";
        }
      }
      continue;
    }
    if (/^(none|-|nil|na|n\/a)$/i.test(raw)) {
      r.values.reportsTo = "";
      const cur = ctx.people.find((p) => p.phone === r.values!.phone)?.reports_to;
      if (cur && r.kind !== "error") {
        r.changes = [...(r.changes ?? []), "reports to nobody"];
        if (r.kind === "same") r.kind = "update";
      }
      continue;
    }
    const ph = phone10(raw);
    const hits = ph ? (fileByPhone.has(ph) || byPhone.get(ph)?.role === "rep" ? [{ phone: ph, name: fileByPhone.get(ph)?.values?.name ?? byPhone.get(ph)!.name }] : []) : repsByName.get(key(raw)) ?? [];
    if (hits.length !== 1) {
      (r.warnings ??= []).push(hits.length ? `"${raw}" matches more than one salesman; use his mobile number. Reports to left unchanged` : `"${raw}" in Reports to not found (use his mobile number); left unchanged`);
      continue;
    }
    const mgr = hits[0];
    if (mgr.phone === r.values.phone) {
      (r.warnings ??= []).push("a salesman can't report to himself; Reports to left unchanged");
      continue;
    }
    r.values.reportsTo = mgr.phone;
    if (r.kind === "error") continue;
    // whoever someone reports to must be a level above: a rep's boss at least a sales manager,
    // a sales manager's boss a regional manager
    const need: Tier = tierNow(r.values.phone) === "rep" ? "sales_manager" : "regional_manager";
    if (RANK[tierNow(mgr.phone)] < RANK[need]) {
      promote.set(mgr.phone, need);
      (r.warnings ??= []).push(`${mgr.name} will be made a ${TIER_NAME[need]}`);
    }
    const existing = ctx.people.find((p) => p.phone === r.values!.phone);
    const curPhone = existing?.reports_to ? ctx.people.find((p) => p.id === existing.reports_to)?.phone : null;
    if (curPhone !== mgr.phone) {
      if (r.kind === "new") r.changes = [...(r.changes ?? []), `reports to ${mgr.name}`];
      else {
        r.changes = [...(r.changes ?? []), `reports to → ${mgr.name}`];
        if (r.kind === "same") r.kind = "update";
      }
    }
  }
  return { rows: out, distributors: [...dists.values()], routes: [...routes.values()], promote: [...promote].map(([phone, tier]) => ({ phone, tier })) };
}
