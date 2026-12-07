import { ActionForm } from "@/components/action-form";
import { PageHead } from "@/components/ui";
import { requireManager } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { WEEKDAYS } from "@/lib/format";

import { saveBeat } from "../actions";

type Beat = { id: string; name: string; rep_id: string | null; distributor_id: string | null; days: number[]; active: boolean };
type Rep = { id: string; name: string };
type Dist = { id: string; name: string; code: string | null };

function BeatFields({ beat, reps, dists }: { beat?: Beat; reps: Rep[]; dists: Dist[] }) {
  return (
    <>
      {beat ? <input type="hidden" name="id" value={beat.id} /> : null}
      <label className="min-w-40 flex-1 text-sm">
        <span className="label">Beat name</span>
        <input name="name" defaultValue={beat?.name} required className="input" placeholder="e.g. Kothrud" />
      </label>
      <label className="text-sm">
        <span className="label">Rep</span>
        <select name="rep_id" defaultValue={beat?.rep_id ?? ""} className="input">
          <option value="">Unassigned</option>
          {reps.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="label">Distributor</span>
        <select name="distributor_id" defaultValue={beat?.distributor_id ?? ""} className="input">
          <option value="">Rep&apos;s main distributor</option>
          {dists.map((d) => (
            <option key={d.id} value={d.id}>{d.code ? `${d.code} · ${d.name}` : d.name}</option>
          ))}
        </select>
      </label>
      <fieldset className="text-sm">
        <legend className="label">Runs on</legend>
        <div className="flex gap-1">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="cursor-pointer">
              <input type="checkbox" name="days" value={i} defaultChecked={beat?.days.includes(i)} className="peer sr-only" />
              <span className="grid h-10 w-11 place-items-center rounded-lg border border-line text-xs font-bold peer-checked:border-ok peer-checked:bg-ok peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-brand">
                {d}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {beat ? (
        <label className="text-sm">
          <span className="label">Status</span>
          <select name="active" defaultValue={beat.active ? "on" : "off"} className="input">
            <option value="on">Active</option>
            <option value="off">Archived</option>
          </select>
        </label>
      ) : null}
      <button className="btn btn-primary">{beat ? "Save" : "Create beat"}</button>
    </>
  );
}

export default async function Beats() {
  const { db } = await requireManager();
  const [beats, reps, counts, dists] = await Promise.all([
    db.from("beats").select("*").order("name"),
    db.from("profiles").select("id, name").eq("role", "rep").eq("active", true).order("name"),
    fetchAll<{ beat_id: string }>((a, b) => db.from("retailers").select("beat_id").eq("status", "active").range(a, b)),
    db.from("distributors").select("id, name, code").order("name"),
  ]);
  const distList = (dists.data ?? []) as Dist[];
  const distName = new Map(distList.map((d) => [d.id, d.name]));
  const n = new Map<string, number>();
  for (const r of counts) n.set(r.beat_id, (n.get(r.beat_id) ?? 0) + 1);
  const list = (beats.data ?? []) as Beat[];
  const repList = (reps.data ?? []) as Rep[];
  const repName = new Map(repList.map((r) => [r.id, r.name]));

  return (
    <>
      <PageHead title="Beats" sub="A beat is a route of outlets. Each rep sees the beat scheduled for today first. A rep can have routes under different distributors; orders from a route go to its distributor." />
      <section className="card mb-4">
        <h2 className="mb-3 font-extrabold">New beat</h2>
        <ActionForm action={saveBeat} className="flex flex-wrap items-end gap-3">
          <BeatFields reps={repList} dists={distList} />
        </ActionForm>
      </section>
      <div className="space-y-3">
        {list.map((b) => (
          <section key={b.id} className={`card ${b.active ? "" : "opacity-60"}`}>
            <p className="mb-2 text-sm text-muted">
              {n.get(b.id) ?? 0} approved outlets · {b.rep_id ? repName.get(b.rep_id) ?? "inactive rep" : "no rep"}
              {b.distributor_id ? ` · ${distName.get(b.distributor_id) ?? "distributor"}` : ""}
            </p>
            <ActionForm action={saveBeat} className="flex flex-wrap items-end gap-3">
              <BeatFields beat={b} reps={repList} dists={distList} />
            </ActionForm>
          </section>
        ))}
        {!list.length ? <p className="card text-muted">No beats yet. Create one above, then assign outlets to it as reps add them.</p> : null}
      </div>
    </>
  );
}
