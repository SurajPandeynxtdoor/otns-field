import { requireManager } from "@/lib/auth";

// Distributors or salesmen as a CSV in the layout the Team uploads read.
// ?kind=distributors|salesmen, and &template=1 for headings only. PINs are never exported.
export async function GET(req: Request) {
  const { db } = await requireManager();
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") === "salesmen" ? "salesmen" : "distributors";
  const template = url.searchParams.get("template") === "1";
  let head: string[];
  let rows: unknown[][] = [];
  if (kind === "distributors") {
    head = ["DistCode", "DistName", "City", "Phone", "GSTIN", "Active"];
    if (!template) {
      const { data } = await db.from("distributors").select("code, name, city, phone, gstin, active").order("name");
      rows = (data ?? []).map((d) => [d.code, d.name, d.city, d.phone, d.gstin, d.active ? "yes" : "no"]);
    }
  } else {
    head = ["Salesman", "Mobile", "PIN", "DistCode", "DistName", "Route", "Active"];
    if (!template) {
      const [reps, dists, beats] = await Promise.all([
        db.from("profiles").select("id, name, phone, distributor_id, active").eq("role", "rep").order("name"),
        db.from("distributors").select("id, name, code"),
        db.from("beats").select("name, rep_id").order("name"),
      ]);
      rows = (reps.data ?? []).map((r) => {
        const d = (dists.data ?? []).find((x) => x.id === r.distributor_id);
        const routes = (beats.data ?? []).filter((b) => b.rep_id === r.id).map((b) => b.name);
        return [r.name, r.phone, "", d?.code, d?.name, routes.join("; "), r.active ? "yes" : "no"];
      });
    }
  }
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${template ? `${kind}-template` : `only-truth-${kind}`}.csv"` },
  });
}
