"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { importTargets, type Result } from "@/app/(dash)/actions";
import { parseCsv } from "@/lib/team-import";
import { type Cell, planTargetImport, type TContext, type TPlan } from "@/lib/target-import";

type Loaded = { fileName: string; sheet: string; rows: Cell[][]; plan: TPlan };

async function readFile(file: File, ctx: TContext): Promise<Loaded> {
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
    const rows = parseCsv(await file.text());
    const plan = planTargetImport(rows, ctx);
    if (plan.error) throw new Error(plan.error);
    return { fileName: file.name, sheet: "CSV", rows, plan };
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Upload an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and save as .xlsx.");
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  let best: Loaded | null = null;
  let firstError = "";
  for (const s of await readXlsxFile(file)) {
    const rows = s.data as Cell[][];
    const plan = planTargetImport(rows, ctx);
    if (plan.error) firstError ||= plan.error;
    else if (!best || plan.rows.length > best.plan.rows.length) best = { fileName: file.name, sheet: s.sheet, rows, plan };
  }
  if (!best) throw new Error(firstError || "No usable sheet found.");
  return best;
}

const TONE = { new: "bg-ok-soft text-ok", update: "bg-warn-soft text-warn", same: "bg-bg text-muted", error: "bg-bad-soft text-bad" } as const;
const LABEL = { new: "New", update: "Update", same: "No change", error: "Skipped" } as const;

export function TargetsImport({ ctx }: { ctx: TContext }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [msg, setMsg] = useState<Result>(null);
  const [reading, setReading] = useState(false);
  const [saving, start] = useTransition();

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    setLoaded(null);
    setReading(true);
    try {
      setLoaded(await readFile(file, ctx));
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "Couldn't read that file" });
    } finally {
      setReading(false);
    }
  };
  const rows = loaded?.plan.rows ?? [];
  const count = (k: keyof typeof LABEL) => rows.filter((r) => r.kind === k).length;
  const toApply = count("new") + count("update");
  const shown = rows.filter((r) => r.kind !== "same" || r.warnings?.length);
  const otherWeeks = (loaded?.plan.weeks ?? []).filter((w) => w !== ctx.defaultWeek);

  const apply = () =>
    start(async () => {
      if (!loaded) return;
      const res = await importTargets(JSON.stringify(loaded.rows), ctx.defaultWeek);
      setMsg(res);
      if (res?.ok) {
        setLoaded(null);
        router.refresh();
      }
    });

  return (
    <section className="card mb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="font-extrabold">Upload targets</h2>
          <p className="mt-1 text-sm text-muted">
            One row per person and SKU: <b>Week start</b> (Monday; leave the column out for this week), <b>Mobile</b> (or Salesman), <b>SKU</b> and <b>Target cases</b>. For a
            person&apos;s total ₹ target, put <b>TOTAL</b> in SKU and the amount in a <b>Target ₹</b> column. Set targets for reps (and for managers&apos; own sales): a manager&apos;s
            team figures add up by themselves. A row replaces that person&apos;s target for that SKU and week.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/targets/export?week=${ctx.defaultWeek}&template=1`} className="btn">Blank template</a>
          <a href={`/targets/export?week=${ctx.defaultWeek}`} className="btn">Download this week</a>
          <label className={`btn btn-primary cursor-pointer ${reading || saving ? "pointer-events-none opacity-50" : ""}`}>
            {reading ? "Reading…" : "Upload target sheet"}
            <input
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      {msg?.error ? <p className="mt-3 text-sm font-bold text-bad" role="alert">{msg.error}</p> : null}
      {msg?.ok ? <p className="mt-3 text-sm font-bold text-ok" role="status">{msg.ok}</p> : null}

      {loaded ? (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span>
              <b>{loaded.fileName}</b>
              {loaded.sheet !== "CSV" ? ` · sheet "${loaded.sheet}"` : ""}
            </span>
            <span className="text-ok">{count("new")} new</span>
            <span className="text-warn">{count("update")} to update</span>
            <span className="text-muted">{count("same")} unchanged</span>
            <span className="text-bad">{count("error")} skipped</span>
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn" onClick={() => setLoaded(null)} disabled={saving}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={apply} disabled={!toApply || saving}>
                {saving ? "Saving…" : toApply ? `Save ${toApply} target${toApply > 1 ? "s" : ""}` : "Nothing to save"}
              </button>
            </span>
          </div>
          {otherWeeks.length ? (
            <p className="mt-2 text-xs text-warn">
              This file also sets targets for the week{otherWeeks.length > 1 ? "s" : ""} of {otherWeeks.join(", ")}. Those rows show as new here even if they replace a target.
            </p>
          ) : null}
          {shown.length ? (
            <div className="mt-3 max-h-[420px] overflow-auto">
              <table className="tbl min-w-[680px]">
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Result</th>
                    <th>Person · SKU</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.line}>
                      <td className="num">{r.line}</td>
                      <td><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.kind]}`}>{LABEL[r.kind]}</span></td>
                      <td className="font-bold">{r.label}</td>
                      <td className="text-xs">
                        {r.problems?.length ? <div className="text-bad">{r.problems.join("; ")}</div> : null}
                        {r.changes?.length ? <div>{r.changes.join("; ")}</div> : null}
                        {r.warnings?.length ? <div className="text-warn">{r.warnings.join("; ")}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">Every row matches what&apos;s already saved.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
