import { requireManager } from "@/lib/auth";
import { TIER_NAME, type Tier } from "@/lib/team-import";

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
    head = ["Salesman", "Mobile", "PIN", "DistCode", "DistName", "Route", "Active", "Level", "Reports to"];
    if (!template) {
      const [reps, dists, beats] = await Promise.all([
        db.from("profiles").select("id, name, phone, distributor_id, active, tier, reports_to").eq("role", "rep").order("name"),
        db.from("distributors").select("id, name, code"),
        db.from("beats").select("name, rep_id, distributor_id").order("name"),
      ]);
      // one row per salesman per distributor: main distributor first, then each other
      // distributor whose routes he runs (the upload reads repeated rows the same way)
      const dist = (id: string | null) => (dists.data ?? []).find((x) => x.id === id);
      rows = (reps.data ?? []).flatMap((r) => {
        const mine = (beats.data ?? []).filter((b) => b.rep_id === r.id);
        const groups = new Map<string | null, string[]>([[r.distributor_id, []]]);
        for (const b of mine) {
          const dk = b.distributor_id ?? r.distributor_id;
          groups.set(dk, [...(groups.get(dk) ?? []), b.name]);
        }
        const boss = (reps.data ?? []).find((x) => x.id === r.reports_to);
        // sales manager and reports-to go on his first row only (repeated rows only add routes)
        return [...groups].map(([dk, routes], i) => [r.name, r.phone, "", dist(dk)?.code, dist(dk)?.name, routes.join("; "), r.active ? "yes" : "no", i ? "" : TIER_NAME[(r.tier as Tier) in TIER_NAME ? (r.tier as Tier) : "rep"], i ? "" : boss?.phone ?? ""]);
      });
    }
  }
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${template ? `${kind}-template` : `only-truth-${kind}`}.csv"` },
  });
}
