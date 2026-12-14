// Weekly targets: adds up target_progress() rows into each person's own figures and, for sales
// managers and regional managers, the figures of everyone below them. Copy of
// apps/web/lib/targets.ts (without the web-only parts); keep the two in step.

import { istDate } from './format';

function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type ProgressRow = {
  rep_id: string;
  product_id: string | null;
  target_cases: number | null;
  target_value: number | null;
  achieved_cases: number | null;
  achieved_value: number | null;
};
export type Person = { id: string; name: string; tier: string; reports_to: string | null; active: boolean };
export type Figures = {
  valueTarget: number | null; // the ₹ total target(s); null when none set
  effValueTarget: number; // ₹ target to measure against: the total target, or else the SKU targets' worth
  valueAchieved: number; // delivered sales, ₹ ex-GST
  skuValueTarget: number; // ₹ worth of the SKU case targets
  casesTarget: number;
  casesAchieved: number; // delivered cases of every SKU
  bySku: Map<string, { casesTarget: number | null; casesAchieved: number; valueTarget: number | null; valueAchieved: number }>;
};
export type Node = { person: Person; depth: number; own: Figures; all: Figures; below: number };

/** Monday of the week that `ymd` falls in. */
export function weekOf(ymd: string = istDate()): string {
  const d = new Date(ymd + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDays(ymd, -dow);
}

const empty = (): Figures => ({ valueTarget: null, effValueTarget: 0, valueAchieved: 0, skuValueTarget: 0, casesTarget: 0, casesAchieved: 0, bySku: new Map() });

function add(into: Figures, f: Figures) {
  if (f.valueTarget != null) into.valueTarget = (into.valueTarget ?? 0) + f.valueTarget;
  into.effValueTarget += f.effValueTarget;
  into.valueAchieved += f.valueAchieved;
  into.skuValueTarget += f.skuValueTarget;
  into.casesTarget += f.casesTarget;
  into.casesAchieved += f.casesAchieved;
  for (const [k, v] of f.bySku) {
    const t = into.bySku.get(k) ?? { casesTarget: null, casesAchieved: 0, valueTarget: null, valueAchieved: 0 };
    if (v.casesTarget != null) t.casesTarget = (t.casesTarget ?? 0) + v.casesTarget;
    if (v.valueTarget != null) t.valueTarget = (t.valueTarget ?? 0) + v.valueTarget;
    t.casesAchieved += v.casesAchieved;
    t.valueAchieved += v.valueAchieved;
    into.bySku.set(k, t);
  }
}

function ownFigures(rows: ProgressRow[]): Figures {
  const f = empty();
  for (const r of rows) {
    if (r.product_id == null) {
      if (r.target_value != null) f.valueTarget = (f.valueTarget ?? 0) + Number(r.target_value);
      f.valueAchieved += Number(r.achieved_value ?? 0);
      continue;
    }
    const ct = r.target_cases == null ? null : Number(r.target_cases);
    const vt = r.target_value == null ? null : Number(r.target_value);
    f.casesTarget += ct ?? 0;
    f.skuValueTarget += vt ?? 0;
    f.casesAchieved += Number(r.achieved_cases ?? 0);
    f.bySku.set(r.product_id, { casesTarget: ct, casesAchieved: Number(r.achieved_cases ?? 0), valueTarget: vt, valueAchieved: Number(r.achieved_value ?? 0) });
  }
  f.effValueTarget = f.valueTarget ?? f.skuValueTarget;
  return f;
}

/**
 * People in tree order (each manager followed by the people below him), with their own figures
 * and the figures of their whole team (themselves included). Roots are people whose manager the
 * viewer can't see (for a sales manager: himself).
 */
export function buildTree(people: Person[], rows: ProgressRow[]): Node[] {
  const byRep = new Map<string, ProgressRow[]>();
  for (const r of rows) byRep.set(r.rep_id, [...(byRep.get(r.rep_id) ?? []), r]);
  const ids = new Set(people.map((p) => p.id));
  const kids = new Map<string, Person[]>();
  for (const p of people) if (p.reports_to && ids.has(p.reports_to)) kids.set(p.reports_to, [...(kids.get(p.reports_to) ?? []), p]);
  const rank = (p: Person) => (p.tier === "regional_manager" ? 0 : p.tier === "sales_manager" ? 1 : 2);
  const order = (a: Person, b: Person) => rank(a) - rank(b) || a.name.localeCompare(b.name);
  const out: Node[] = [];
  const seen = new Set<string>();
  const walk = (p: Person, depth: number): { all: Figures; count: number } => {
    seen.add(p.id);
    const own = ownFigures(byRep.get(p.id) ?? []);
    const node: Node = { person: p, depth, own, all: empty(), below: 0 };
    out.push(node);
    add(node.all, own);
    for (const k of (kids.get(p.id) ?? []).sort(order)) {
      if (seen.has(k.id)) continue;
      const r = walk(k, depth + 1);
      add(node.all, r.all);
      node.below += 1 + r.count;
    }
    return { all: node.all, count: node.below };
  };
  for (const p of people.filter((p) => !p.reports_to || !ids.has(p.reports_to)).sort(order)) walk(p, 0);
  for (const p of people) if (!seen.has(p.id)) walk(p, 0); // safety: anyone in a loop
  return out;
}

export const pct = (done: number, target: number | null) => (target ? Math.round((done / target) * 100) : null);
export const TIER_SHORT: Record<string, string> = { rep: "Rep", sales_manager: "SM", regional_manager: "RSM" };
export { addDays };
