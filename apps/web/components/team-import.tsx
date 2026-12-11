"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { importDistributors, importReps, type Result } from "@/app/(dash)/actions";
import { type Cell, type ExistingDistributor, parseCsv, type Planned, planDistributorImport, planRepImport, type RepContext, type RepPlan } from "@/lib/team-import";

type Kind = "distributors" | "salesmen";
type AnyPlan = { rows: Planned<{ phone?: string | null; code?: string | null }>[]; error?: string; extra?: RepPlan };
type Loaded = { fileName: string; sheet: string; rows: Cell[][]; plan: AnyPlan };

function plan(kind: Kind, rows: Cell[][], ctx: RepContext): AnyPlan {
  if (kind === "distributors") return planDistributorImport(rows, ctx.distributors);
  const p = planRepImport(rows, ctx);
  return { rows: p.rows, error: p.error, extra: p };
}

async function readFile(file: File, kind: Kind, ctx: RepContext): Promise<Loaded> {
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
    const rows = parseCsv(await file.text());
    const p = plan(kind, rows, ctx);
    if (p.error) throw new Error(p.error);
    return { fileName: file.name, sheet: "CSV", rows, plan: p };
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Upload an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and save as .xlsx.");
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  let best: Loaded | null = null;
  let firstError = "";
  for (const s of await readXlsxFile(file)) {
    const rows = s.data as Cell[][];
    const p = plan(kind, rows, ctx);
    if (p.error) firstError ||= p.error;
    else if (!best || p.rows.length > best.plan.rows.length) best = { fileName: file.name, sheet: s.sheet, rows, plan: p };
  }
  if (!best) throw new Error(firstError || "No usable sheet found.");
  return best;
}

const TONE = { new: "bg-ok-soft text-ok", update: "bg-warn-soft text-warn", same: "bg-bg text-muted", error: "bg-bad-soft text-bad" } as const;
const LABEL = { new: "New", update: "Update", same: "No change", error: "Skipped" } as const;

const COPY: Record<Kind, { title: string; body: React.ReactNode; button: string }> = {
  distributors: {
    title: "Upload distributors",
    body: (
      <>
        Columns: <b>DistCode, DistName</b>, and optionally <b>City</b>, <b>Phone</b>, <b>GSTIN</b>, <b>Active</b> (yes/no). Matched by code, then by name; new ones are added.
      </>
    ),
    button: "Upload distributor list",
  },
  salesmen: {
    title: "Upload salesmen",
    body: (
      <>
        Columns: <b>Salesman</b> (name), <b>Mobile</b> (their login), and optionally <b>PIN</b> (6 digits), <b>DistCode/DistName</b>, <b>Route</b> (several separated by ; or ,) and{" "}
        <b>Active</b>. New salesmen get a login; if there&apos;s no PIN, one is generated and shown once after the import. Existing salesmen are matched by mobile and their PIN only
        changes if the file gives one. Each route listed is given to that salesman (new routes are created). <b>Works for several distributors or towns?</b> Repeat his
        row once per distributor, each with that distributor&apos;s routes; the first row&apos;s distributor is his main one. <b>Managers:</b> put{" "}
        <b>Level</b> (sales rep, sales manager or regional manager), and in <b>Reports to</b> the mobile number of the person above him (none to remove it).
      </>
    ),
    button: "Upload salesman list",
  },
};

function pinsCsv(pins: NonNullable<NonNullable<Result>["pins"]>) {
  const lines = ["Salesman,Mobile,PIN", ...pins.map((p) => `"${p.name.replace(/"/g, '""')}",${p.phone},${p.pin}`)];
  return URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
}

export function TeamImport({ kind, ctx }: { kind: Kind; ctx: RepContext }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [msg, setMsg] = useState<Result>(null);
  const [reading, setReading] = useState(false);
  const [saving, start] = useTransition();
  const copy = COPY[kind];

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    setLoaded(null);
    setReading(true);
    try {
      setLoaded(await readFile(file, kind, ctx));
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
  const extra = loaded?.plan.extra;

  const apply = () =>
    start(async () => {
      if (!loaded) return;
      const json = JSON.stringify(loaded.rows);
      const res = kind === "distributors" ? await importDistributors(json) : await importReps(json);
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
          <h2 className="font-extrabold">{copy.title}</h2>
          <p className="mt-1 text-sm text-muted">{copy.body}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/team/export?kind=${kind}&template=1`} className="btn">Blank template</a>
          <a href={`/team/export?kind=${kind}`} className="btn">Download current</a>
          <label className={`btn btn-primary cursor-pointer ${reading || saving ? "pointer-events-none opacity-50" : ""}`}>
            {reading ? "Reading…" : copy.button}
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
      {msg?.pins?.length ? (
        <div className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm">
          <p className="font-bold">New logins: share each PIN with that salesman. This list is shown only now.</p>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Salesman</th>
                  <th>Mobile</th>
                  <th>PIN</th>
                </tr>
              </thead>
              <tbody>
                {msg.pins.map((p) => (
                  <tr key={p.phone}>
                    <td>{p.name}</td>
                    <td>{p.phone}</td>
                    <td className="font-mono font-bold">{p.pin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <a href={pinsCsv(msg.pins)} download="new-salesman-pins.csv" className="btn mt-2">Download PINs (CSV)</a>
        </div>
      ) : null}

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
                {saving ? "Saving…" : toApply ? `Apply ${toApply} change${toApply > 1 ? "s" : ""}` : "Nothing to apply"}
              </button>
            </span>
          </div>
          {extra && (extra.routes.length || extra.distributors.some((d) => !d.id)) ? (
            <p className="mt-2 text-xs text-muted">
              Routes: {extra.routes.map((r) => `${r.name}${r.id ? "" : " (new)"}${r.fromRep ? ` (from ${r.fromRep})` : ""}`).join(", ") || "none"}.
              {extra.distributors.some((d) => !d.id) ? ` New distributors: ${extra.distributors.filter((d) => !d.id).map((d) => d.name).join(", ")}.` : ""}
            </p>
          ) : null}
          {shown.length ? (
            <div className="mt-3 max-h-[420px] overflow-auto">
              <table className="tbl min-w-[680px]">
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Result</th>
                    <th>{kind === "distributors" ? "Distributor" : "Salesman"}</th>
                    <th>{kind === "distributors" ? "Code" : "Mobile"}</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.line}>
                      <td className="num">{r.line}</td>
                      <td><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.kind]}`}>{LABEL[r.kind]}</span></td>
                      <td className="font-bold">{r.label}</td>
                      <td>{(kind === "distributors" ? r.values?.code : r.values?.phone) ?? "—"}</td>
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
            <p className="mt-3 text-sm text-muted">Every row matches what&apos;s already saved. Nothing to change.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

export type { ExistingDistributor };
