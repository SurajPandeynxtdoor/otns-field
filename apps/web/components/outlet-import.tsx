"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { importOutlets } from "@/app/(dash)/actions";
import { type Cell, type Context, type OutletPlan, parseCsv, planOutletImport } from "@/lib/outlet-import";

type Loaded = { fileName: string; sheet: string; rows: Cell[][]; plan: OutletPlan };

async function readFile(file: File, ctx: Context): Promise<Loaded> {
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
    const rows = parseCsv(await file.text());
    const plan = planOutletImport(rows, ctx);
    if (plan.error) throw new Error(plan.error);
    return { fileName: file.name, sheet: "CSV", rows, plan };
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Upload an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and save as .xlsx.");
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  let best: Loaded | null = null;
  for (const s of await readXlsxFile(file)) {
    const rows = s.data as Cell[][];
    const plan = planOutletImport(rows, ctx);
    if (!plan.error && (!best || plan.rows.length > best.plan.rows.length)) best = { fileName: file.name, sheet: s.sheet, rows, plan };
  }
  if (!best) throw new Error("None of the sheets has a header row with an Outlet code column and a Route column.");
  return best;
}

const TONE = { new: "bg-ok-soft text-ok", update: "bg-warn-soft text-warn", same: "bg-bg text-muted", error: "bg-bad-soft text-bad" } as const;
const LABEL = { new: "New", update: "Update", same: "No change", error: "Skipped" } as const;

export function OutletImport({ ctx }: { ctx: Context }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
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

  const plan = loaded?.plan;
  const count = (k: keyof typeof LABEL) => plan?.rows.filter((r) => r.kind === k).length ?? 0;
  const toApply = count("new") + count("update");
  const shown = (plan?.rows ?? []).filter((r) => r.kind !== "same" || r.warnings?.length);
  const newDists = plan?.distributors.filter((d) => !d.id) ?? [];
  const newBeats = plan?.beats.filter((b) => !b.id) ?? [];

  const apply = () =>
    start(async () => {
      if (!loaded) return;
      const res = await importOutlets(JSON.stringify(loaded.rows));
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
          <h2 className="font-extrabold">Add outlets from a spreadsheet</h2>
          <p className="mt-1 text-sm text-muted">
            Upload your outlet list (.xlsx or CSV) with <b>Area, Zone, DistCode, DistName, Outlet code, Route, Salesman, Mobile number, GST</b>. Outlets match by outlet code: new
            ones are added and approved, existing ones updated. New routes and distributors are created. Outlets get their GPS location from the rep&apos;s first check-in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/outlets/export?template=1" className="btn">Blank template</a>
          <a href="/outlets/export" className="btn">Download outlets</a>
          <label className={`btn btn-primary cursor-pointer ${reading || saving ? "pointer-events-none opacity-50" : ""}`}>
            {reading ? "Reading…" : "Upload outlet list"}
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
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer font-bold">How each column is used</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li><b>Outlet code</b> (required): the outlet&apos;s ID, and its name unless you add an <b>Outlet name</b> column.</li>
          <li><b>Route</b> (required): the beat the outlet belongs to. New routes are created; set their weekdays on the Beats page.</li>
          <li><b>Salesman</b>: matched by name to a rep on the Team page and given the route if it has no rep yet. Add missing reps on Team first.</li>
          <li><b>DistCode / DistName</b>: the outlet&apos;s distributor; its orders go there. New distributors are created.</li>
          <li><b>Mobile number</b> and <b>GST</b>: kept if valid (10-digit mobile, 15-character GSTIN), otherwise left blank with a warning.</li>
          <li>Optional: <b>Owner</b>, <b>Address</b>, <b>Pincode</b>, <b>Outlet type</b>. Outlets not in the file are never changed.</li>
        </ul>
      </details>

      {msg?.error ? <p className="mt-3 text-sm font-bold text-bad" role="alert">{msg.error}</p> : null}
      {msg?.ok ? <p className="mt-3 text-sm font-bold text-ok" role="status">{msg.ok}</p> : null}

      {loaded && plan ? (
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
                {saving ? "Saving…" : toApply ? `Apply ${toApply} outlet${toApply > 1 ? "s" : ""}` : "Nothing to apply"}
              </button>
            </span>
          </div>

          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-bg p-3 text-sm">
              <div className="font-bold">Routes ({plan.beats.length})</div>
              <ul className="mt-1 space-y-0.5">
                {plan.beats.map((b) => (
                  <li key={b.name}>
                    {b.name} · {b.repName ?? <span className="text-warn">no rep</span>}
                    {!b.id ? <span className="ml-1 text-xs font-bold text-ok">new</span> : b.assignRep ? <span className="ml-1 text-xs font-bold text-warn">rep assigned</span> : null}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl bg-bg p-3 text-sm">
              <div className="font-bold">Distributors ({plan.distributors.length})</div>
              <ul className="mt-1 space-y-0.5">
                {plan.distributors.map((d) => (
                  <li key={d.key}>
                    {d.name}
                    {d.code ? ` (${d.code})` : ""}
                    {!d.id ? <span className="ml-1 text-xs font-bold text-ok">new</span> : null}
                  </li>
                ))}
                {!plan.distributors.length ? <li className="text-muted">None in file</li> : null}
              </ul>
            </div>
            <div className="rounded-xl bg-bg p-3 text-sm">
              <div className="font-bold">Salesmen not found ({plan.unknownSalesmen.length})</div>
              {plan.unknownSalesmen.length ? (
                <>
                  <p className="mt-1 text-xs text-muted">Add them on Team (with a PIN), then upload again or assign their routes on Beats.</p>
                  <ul className="mt-1 space-y-0.5">
                    {plan.unknownSalesmen.slice(0, 12).map((s) => <li key={s}>{s}</li>)}
                    {plan.unknownSalesmen.length > 12 ? <li className="text-muted">…and {plan.unknownSalesmen.length - 12} more</li> : null}
                  </ul>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted">All matched.</p>
              )}
            </div>
          </div>
          {newBeats.length || newDists.length ? (
            <p className="mt-2 text-xs text-muted">
              Applying also creates {newBeats.length} route{newBeats.length === 1 ? "" : "s"} and {newDists.length} distributor{newDists.length === 1 ? "" : "s"}.
            </p>
          ) : null}

          {shown.length ? (
            <div className="mt-3 max-h-[460px] overflow-auto">
              <table className="tbl min-w-[760px]">
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Result</th>
                    <th>Outlet</th>
                    <th>Route</th>
                    <th>Mobile</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, 500).map((r) => (
                    <tr key={r.line}>
                      <td className="num">{r.line}</td>
                      <td><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.kind]}`}>{LABEL[r.kind]}</span></td>
                      <td>
                        <div className="font-bold">{r.label}</div>
                        {r.values?.area ? <div className="text-xs text-muted">{[r.values.area, r.values.zone].filter(Boolean).join(" · ")}</div> : null}
                      </td>
                      <td>{r.values?.route ?? "—"}</td>
                      <td>{r.values?.phone ?? "—"}</td>
                      <td className="text-xs">
                        {r.problems?.length ? <div className="text-bad">{r.problems.join("; ")}</div> : null}
                        {r.changes?.length ? <div>{r.changes.join("; ")}</div> : null}
                        {r.warnings?.length ? <div className="text-warn">{r.warnings.join("; ")}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length > 500 ? <p className="mt-2 text-xs text-muted">Showing the first 500 rows of {shown.length}.</p> : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">Every row matches what&apos;s already saved. Nothing to change.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
