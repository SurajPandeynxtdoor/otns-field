import { ActionForm } from "@/components/action-form";
import { PageHead } from "@/components/ui";
import { requireManager } from "@/lib/auth";

import { saveProduct } from "../actions";

type P = { id: string; sku: string; name: string; short_name: string; category: string; pack_size: string; mrp: number; ptr: number; gst_rate: number; case_size: number; color: string; active: boolean; sort: number };

function ProductFields({ p }: { p?: P }) {
  const margin = p && p.mrp ? Math.round((1 - (p.ptr * (1 + p.gst_rate / 100)) / p.mrp) * 100) : null;
  const num = "input w-24 text-right";
  return (
    <>
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <label className="text-sm">
        <span className="label">SKU</span>
        <input name="sku" defaultValue={p?.sku} required className="input w-28 uppercase" />
      </label>
      <label className="min-w-64 flex-1 text-sm">
        <span className="label">Product name</span>
        <input name="name" defaultValue={p?.name} required className="input" />
      </label>
      <label className="text-sm">
        <span className="label">Short label</span>
        <input name="short_name" defaultValue={p?.short_name} className="input w-32" />
      </label>
      <label className="text-sm">
        <span className="label">Category</span>
        <input name="category" defaultValue={p?.category ?? "Makhana"} className="input w-28" />
      </label>
      <label className="text-sm">
        <span className="label">Pack</span>
        <input name="pack_size" defaultValue={p?.pack_size} required className="input w-20" placeholder="70 g" />
      </label>
      <label className="text-sm">
        <span className="label">MRP ₹</span>
        <input name="mrp" defaultValue={p?.mrp} required inputMode="decimal" className={num} />
      </label>
      <label className="text-sm">
        <span className="label">PTR ₹</span>
        <input name="ptr" defaultValue={p?.ptr} required inputMode="decimal" className={num} />
      </label>
      <label className="text-sm">
        <span className="label">GST %</span>
        <input name="gst_rate" defaultValue={p?.gst_rate ?? 5} required inputMode="decimal" className="input w-16 text-right" />
      </label>
      <label className="text-sm">
        <span className="label">Case</span>
        <input name="case_size" defaultValue={p?.case_size ?? 24} required inputMode="numeric" className="input w-16 text-right" />
      </label>
      <label className="text-sm">
        <span className="label">Colour</span>
        <input type="color" name="color" defaultValue={p?.color ?? "#c8295f"} className="h-10 w-12 rounded-lg border border-line" />
      </label>
      <label className="text-sm">
        <span className="label">Order</span>
        <input name="sort" defaultValue={p?.sort ?? 100} inputMode="numeric" className="input w-16 text-right" />
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm font-bold">
        <input type="checkbox" name="active" defaultChecked={p ? p.active : true} className="h-5 w-5 accent-ok" />
        Live
      </label>
      <button className="btn btn-primary">{p ? "Save" : "Add product"}</button>
      {margin !== null ? <span className="basis-full text-xs text-muted">Retailer margin on MRP after GST: {margin}%</span> : null}
    </>
  );
}

export default async function Catalog() {
  const { db } = await requireManager();
  const { data } = await db.from("products").select("*").order("sort").order("name");
  const list = (data ?? []) as P[];
  return (
    <>
      <PageHead title="Catalog and prices" sub="PTR is the price to retailer before GST. Changes reach every rep's phone at their next sync. Orders already placed keep their old prices." />
      <div className="space-y-3">
        {list.map((p) => (
          <ActionForm key={p.id} action={saveProduct} className={`card flex flex-wrap items-end gap-3 ${p.active ? "" : "opacity-60"}`}>
            <ProductFields p={p} />
          </ActionForm>
        ))}
        <section className="card">
          <h2 className="mb-3 font-extrabold">Add a product</h2>
          <ActionForm action={saveProduct} className="flex flex-wrap items-end gap-3">
            <ProductFields />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
