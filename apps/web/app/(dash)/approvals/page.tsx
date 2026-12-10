import { ActionForm } from "@/components/action-form";
import { Empty, PageHead } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { day, time } from "@/lib/format";

import { decideRetailer } from "../actions";

export default async function Approvals() {
  const { db, me, scope } = await requireStaff();
  const { data } = await db
    .from("retailers")
    .select("*, beats(name), creator:profiles!retailers_created_by_fkey(name)")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  // a sales manager approves his team's outlets, not his own (the manager does those)
  const list = (data ?? []).filter((r) => scope === "all" || r.created_by !== me.id);
  const paths = list.map((r) => r.photo_path).filter(Boolean) as string[];
  const signed = paths.length ? (await db.storage.from("photos").createSignedUrls(paths, 3600)).data ?? [] : [];
  const photo = new Map(signed.map((x) => [x.path, x.signedUrl]));

  return (
    <>
      <PageHead title={list.length ? `${list.length} new outlet${list.length > 1 ? "s" : ""} to review` : "No outlets waiting"} sub="Outlets your reps add appear here. Orders can only be punched for approved outlets." />
      {list.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => {
            const url = r.photo_path ? photo.get(r.photo_path) : undefined;
            return (
              <article key={r.id} className="card flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight">{r.name}</h2>
                    <p className="text-sm text-muted">
                      {r.outlet_type} · {r.beats?.name ?? "—"}
                    </p>
                  </div>
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`Storefront of ${r.name}`} className="h-20 w-20 rounded-lg border border-line object-cover" />
                    </a>
                  ) : (
                    <span className="grid h-20 w-20 place-items-center rounded-lg bg-bg text-center text-xs text-muted">No photo</span>
                  )}
                </div>
                <p className="text-sm">
                  {[r.owner_name, r.phone].filter(Boolean).join(" · ") || "No owner or phone"}
                </p>
                <p className="text-sm">
                  {[r.address, r.area, r.pincode].filter(Boolean).join(", ") || "No address"}
                </p>
                <p className="text-xs text-muted">
                  {r.gstin ? `GSTIN ${r.gstin} · ` : ""}Added by {r.creator?.name ?? "rep"}, {day(r.created_at)} {time(r.created_at)} ·{" "}
                  <a className="font-bold text-brand" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">
                    see on map
                  </a>
                </p>
                <div className="mt-auto flex gap-2 pt-2">
                  <ActionForm action={decideRetailer} className="flex flex-1 flex-wrap gap-2" confirm="Reject this outlet?">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="rejected" />
                    <button className="btn w-full">Reject</button>
                  </ActionForm>
                  <ActionForm action={decideRetailer} className="flex flex-1 flex-wrap gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="active" />
                    <button className="btn btn-primary w-full">Approve</button>
                  </ActionForm>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty>Nothing to review right now.</Empty>
      )}
    </>
  );
}
