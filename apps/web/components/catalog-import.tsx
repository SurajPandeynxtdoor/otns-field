"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { importProducts } from "@/app/(dash)/actions";
import { type Cell, type ExistingProduct, parseCsv, type PlannedRow, planImport } from "@/lib/catalog-import";

type Loaded = { fileName: string; sheet: string; rows: Cell[][]; plan: PlannedRow[] };

/** Reads an .xlsx or .csv file and picks the sheet that looks like a product list. */
async function readFile(file: File, existing: ExistingProduct[]): Promise<Loaded> {
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
    const rows = parseCsv(await file.text());
    const plan = planImport(rows, existing);
    if (plan.error) throw new Error(plan.error);
    return { fileName: file.name, sheet: "CSV", rows, plan: plan.rows };
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Upload an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and save as .xlsx.");
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  const sheets = await readXlsxFile(file);
  let best: Loaded | null = null;
  for (const s of sheets) {
    const rows = s.data as Cell[][];
    const plan = planImport(rows, existing);
    if (!plan.error && (!best || plan.rows.length > best.plan.length)) best = { fileName: file.name, sheet: s.sheet, rows, plan: plan.rows };
  }
  if (!best) throw new Error("None of the sheets has a header row with a product name (or SKU) column and an MRP column.");
  return best;
}

const TONE: Record<PlannedRow["kind"], string> = {
  new: "bg-ok-soft text-ok",
  update: "bg-warn-soft text-warn",
  same: "bg-bg text-muted",
  error: "bg-bad-soft text-bad",
};
const LABEL: Record<PlannedRow["kind"], string> = { new: "New", update: "Update", same: "No change", error: "Skipped" };

export function CatalogImport({ existing }: { existing: ExistingProduct[] }) {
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
      setLoaded(await readFile(file, existing));
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "Couldn't read that file" });
    } finally {
      setReading(false);
    }
  };

  const count = (k: PlannedRow["kind"]) => loaded?.plan.filter((r) => r.kind === k).length ?? 0;
  const toApply = count("new") + count("update");
  const shown = loaded?.plan.filter((r) => r.kind !== "same") ?? [];

  const apply = () =>
    start(async () => {
      if (!loaded) return;
      const res = await importProducts(JSON.stringify(loaded.rows));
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
          <h2 className="font-extrabold">Import from a spreadsheet</h2>
          <p className="mt-1 text-sm text-muted">
            Upload an Excel (.xlsx) or CSV file to add products or update prices in one go. Rows match existing products by SKU, or by product name if there&apos;s no SKU
            column. Your GT SKU sheet works as it is. Products not in the file are left unchanged, and nothing is saved until you press Apply.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/catalog/export" className="btn">Download catalog (CSV)</a>
          <label className={`btn btn-primary cursor-pointer ${reading || saving ? "pointer-events-none opacity-50" : ""}`}>
            {reading ? "Reading…" : "Upload spreadsheet"}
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
        <summary className="cursor-pointer font-bold">Which columns are read?</summary>
        <p className="mt-1">
          Needed: <b>Product</b> (or Article Description) or <b>SKU</b>, <b>MRP</b>, and <b>Price to retailer (ex-GST)</b> or <b>Retailer landing (incl. GST)</b>. Optional:{" "}
          <b>Short label</b>, <b>Category</b>, <b>Pack</b> (otherwise taken from the name, e.g. &quot;80g jar&quot;), <b>GST %</b> (default 5%), <b>Pcs per case</b> (or Quantity in
          one cs), <b>Live</b> (yes/no), <b>Sort</b>. New products without a SKU get one made up from the name. The header row can be anywhere in the first 10 rows.
        </p>
      </details>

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
              <button type="button" className="btn" onClick={() => setLoaded(null)} disabled={saving}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={apply} disabled={!toApply || saving}>
                {saving ? "Saving…" : toApply ? `Apply ${toApply} change${toApply > 1 ? "s" : ""}` : "Nothing to apply"}
              </button>
            </span>
          </div>
          {shown.length ? (
            <div className="mt-3 max-h-[420px] overflow-auto">
              <table className="tbl min-w-[720px]">
                <thead>
                  <tr>
                    <th className="num">Row</th>
                    <th>Result</th>
                    <th>Product</th>
                    <th>SKU</th>
                    <th className="num">MRP</th>
                    <th className="num">PTR</th>
                    <th>What happens</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.line}>
                      <td className="num">{r.line}</td>
                      <td>
                        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.kind]}`}>{LABEL[r.kind]}</span>
                      </td>
                      <td className="font-bold">{r.label}</td>
                      <td>{r.values?.sku ?? "—"}</td>
                      <td className="num">{r.values ? `₹${r.values.mrp}` : "—"}</td>
                      <td className="num">{r.values ? `₹${r.values.ptr.toFixed(2)}` : "—"}</td>
                      <td className="text-xs">
                        {r.kind === "error" ? <span className="text-bad">{r.problems?.join("; ")}</span> : r.kind === "new" ? <>Added{r.changes?.length ? ` · ${r.changes.join("; ")}` : ""}</> : r.changes?.join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">Every row matches the catalog already. Nothing to change.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
