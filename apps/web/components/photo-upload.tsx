"use client";

import { useRef, useState, useTransition } from "react";

import { removeProductImage, setProductImage } from "@/app/(dash)/actions";

/** Shrinks a photo to at most 800 px on its long side, on a white background, as a JPEG. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNG packs get a white background instead of black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read the photo"))), "image/jpeg", 0.85));
}

export function PhotoUpload({ productId, sku, name, url }: { productId: string; sku: string; name: string; url: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMsg({ error: "Choose an image file (JPG, PNG or WebP)" });
    start(async () => {
      try {
        const small = await shrink(file);
        const fd = new FormData();
        fd.set("id", productId);
        fd.set("sku", sku);
        fd.set("photo", new File([small], `${sku}.jpg`, { type: "image/jpeg" }));
        setMsg(await setProductImage(null, fd));
      } catch (e) {
        setMsg({ error: e instanceof Error ? e.message : "Upload failed" });
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  };

  const remove = () =>
    start(async () => {
      if (!window.confirm(`Remove the photo of ${name}?`)) return;
      const fd = new FormData();
      fd.set("id", productId);
      setMsg(await removeProductImage(null, fd));
    });

  return (
    <div className="flex items-center gap-3">
      <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={name} className="h-full w-full object-contain" />
        ) : (
          <span className="px-1 text-center text-[11px] text-muted">No photo</span>
        )}
      </div>
      <div className="flex flex-col items-start gap-1">
        <label className={`btn cursor-pointer ${pending ? "pointer-events-none opacity-50" : ""}`}>
          {pending ? "Uploading…" : url ? "Change photo" : "Add photo"}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={pending} />
        </label>
        {url ? (
          <button type="button" onClick={remove} disabled={pending} className="text-xs font-bold text-muted hover:text-bad">
            Remove photo
          </button>
        ) : null}
        {msg?.error ? <span className="text-xs font-bold text-bad" role="alert">{msg.error}</span> : null}
        {msg?.ok ? <span className="text-xs font-bold text-ok" role="status">{msg.ok}</span> : null}
      </div>
    </div>
  );
}
