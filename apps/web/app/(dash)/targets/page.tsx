import Link from "next/link";

import { ActionForm } from "@/components/action-form";
import { TargetsImport } from "@/components/targets-import";
import { Kpi, PageHead } from "@/components/ui";
import { copyTargets } from "@/app/(dash)/actions";
import { requireStaff } from "@/lib/auth";
import { addDays, day, inr } from "@/lib/format";
import { buildTree, type Figures, pct, type Person, type ProgressRow, TIER_SHORT, weekOf } from "@/lib/targets";

const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-IN");

function Bar({ p }: { p: number | null }) {
  if (p == null) return <span className="text-muted">—</span>;
  const tone = p >= 100 ? "bg-ok" : p >= 60 ? "bg-warn" : "bg-bad";
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-line">
        <span className={`block h-full ${tone}`} style={{ width: `${Math.min(100, p)}%` }} />
      </span>
      <span className="tabular-nums">{p}%</span>
    </span>
  );
}

export default async function Targets({ searchParams }: { searchParams: Promise<{ week?: string; person?: string }> }) {
  const { db, scope } = await requireStaff();
  const sp = await searchParams;
  const week = weekOf(/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? sp.week : undefined);
  const [people, prog, products, existing] = await Promise.all([
    db.from("profiles").select("id, name, phone, tier, reports_to, active").eq("role", "rep").order("name"),
    db.rpc("target_progress", { p_week: week }),
    db.from("products").select("id, sku, name, short_name, case_size, ptr, sort, active").order("sort"),
    scope === "all" ? db.from("targets").select("rep_id, week_start, product_id, cases, value").eq("week_start", week) : Promise.resolve({ data: [] }),
  ]);
  const rows = (prog.data ?? []) as ProgressRow[];
  const withFigures = new Set(rows.map((r) => r.rep_id));
  const list = ((people.data ?? []) as (Person & { phone: string | null })[]).filter((p) => p.active || withFigures.has(p.id));
  const tree = buildTree(list, rows);
  const roots = tree.filter((n) => n.depth === 0);
  const total = roots.reduce(
    (t, n) => ({ v: t.v + n.all.effValueTarget, a: t.a + n.all.valueAchieved, c: t.c + n.all.casesTarget, ca: t.ca + n.all.casesAchieved }),
    { v: 0, a: 0, c: 0, ca: 0 },
  );
  const chosen = tree.find((n) => n.person.id === sp.person);
  const prods = products.data ?? [];

  const skuTable = (f: Figures) => {
    const lines = prods
      .map((p) => ({ p, s: f.bySku.get(p.id) }))
      .filter(({ p, s }) => s || p.active);
    return (
      <table className="tbl min-w-[640px]">
        <thead>
          <tr>
            <th>SKU</th>
            <th className="num">Target cases</th>
            <th className="num">Delivered cases</th>
            <th>Achieved</th>
            <th className="num">Target ₹</th>
            <th className="num">Delivered ₹</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ p, s }) => (
            <tr key={p.id}>
              <td>
                <b>{p.short_name}</b> <span className="text-xs text-muted">{p.sku}</span>
              </td>
              <td className="num">{s?.casesTarget != null ? num(s.casesTarget) : "—"}</td>
              <td className="num">{num(s?.casesAchieved ?? 0)}</td>
              <td><Bar p={pct(s?.casesAchieved ?? 0, s?.casesTarget ?? null)} /></td>
              <td className="num">{s?.valueTarget != null ? inr(s.valueTarget) : "—"}</td>
              <td className="num">{inr(s?.valueAchieved ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <>
      <PageHead title="Targets" sub={`Week of ${day(week)} – ${day(addDays(week, 6))} · only delivered orders count, by the day the order was taken`}>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/targets?week=${addDays(week, -7)}`} className="btn">← Previous week</Link>
          <Link href={`/targets?week=${addDays(week, 7)}`} className="btn">Next week →</Link>
          {week !== weekOf() ? <Link href="/targets" className="btn">This week</Link> : null}
        </div>
      </PageHead>

      {scope === "all" ? (
        <>
          <TargetsImport
            ctx={{
              people: list.map((p) => ({ id: p.id, name: p.name, phone: p.phone })),
              products: prods.map((p) => ({ id: p.id, sku: p.sku, name: p.name, short_name: p.short_name, case_size: p.case_size, ptr: Number(p.ptr) })),
              existing: (existing.data ?? []).map((e) => ({ ...e, cases: e.cases == null ? null : Number(e.cases), value: e.value == null ? null : Number(e.value) })),
              defaultWeek: week,
            }}
          />
          <ActionForm action={copyTargets} className="mb-4 flex flex-wrap items-center gap-3 text-sm" confirm="Copy last week's targets into this week for everyone who has none yet?">
            <input type="hidden" name="week" value={week} />
            <button className="btn">Copy last week&apos;s targets to this week</button>
            <span className="text-muted">Only for people with no targets this week yet.</span>
          </ActionForm>
        </>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="₹ target" value={inr(total.v)} sub="total targets, or SKU targets' worth" />
        <Kpi label="Delivered" value={inr(total.a)} sub={total.v ? `${pct(total.a, total.v)}% of target` : "no target set"} />
        <Kpi label="Cases target" value={num(total.c)} />
        <Kpi label="Cases delivered" value={num(total.ca)} sub={total.c ? `${pct(total.ca, total.c)}% of target` : undefined} />
      </div>

      {chosen ? (
        <section className="card mb-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold">
              {chosen.person.name} · SKU-wise{chosen.below ? ` (with ${chosen.below} below him)` : ""}
            </h2>
            <Link href={`/targets?week=${week}`} className="text-sm font-bold text-brand">Close</Link>
          </div>
          <div className="overflow-x-auto">{skuTable(chosen.all)}</div>
        </section>
      ) : null}

      <div className="card overflow-x-auto">
        <table className="tbl min-w-[900px]">
          <thead>
            <tr>
              <th>Person</th>
              <th className="num">₹ target</th>
              <th className="num">Delivered ₹</th>
              <th>Achieved</th>
              <th className="num">Target cases</th>
              <th className="num">Delivered cases</th>
              <th>Cases</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tree.map((n) => {
              const f = n.below ? n.all : n.own;
              return (
                <tr key={n.person.id} className={n.below ? "font-bold" : ""}>
                  <td style={{ paddingLeft: `${0.75 + n.depth * 1.25}rem` }}>
                    {n.person.name}{" "}
                    <span className="rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-muted">{TIER_SHORT[n.person.tier] ?? "Rep"}</span>
                    {n.below ? <span className="ml-1 text-xs font-normal text-muted">+ {n.below} below</span> : null}
                  </td>
                  <td className="num">{f.effValueTarget ? inr(f.effValueTarget) : "—"}</td>
                  <td className="num">{inr(f.valueAchieved)}</td>
                  <td><Bar p={pct(f.valueAchieved, f.effValueTarget || null)} /></td>
                  <td className="num">{f.casesTarget ? num(f.casesTarget) : "—"}</td>
                  <td className="num">{num(f.casesAchieved)}</td>
                  <td><Bar p={pct(f.casesAchieved, f.casesTarget || null)} /></td>
                  <td>
                    <Link href={`/targets?week=${week}&person=${n.person.id}`} className="text-sm font-bold text-brand">SKUs</Link>
                  </td>
                </tr>
              );
            })}
            {!tree.length ? (
              <tr>
                <td colSpan={8} className="text-muted">No salesmen yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">
          A manager&apos;s row (bold) is his own sales plus everyone below him. ₹ target is the person&apos;s total ₹ target, or, where none is set, what his SKU targets are worth
          (cases × pieces per case × price to retailer, ex-GST).
        </p>
      </div>
    </>
  );
}
