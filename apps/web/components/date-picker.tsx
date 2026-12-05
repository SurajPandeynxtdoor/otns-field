"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Date field that puts ?date=YYYY-MM-DD in the address bar. */
export function DatePicker({ value, max }: { value: string; max: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm font-bold">
      Day
      <input
        type="date"
        className="input w-auto"
        value={value}
        max={max}
        onChange={(e) => {
          const p = new URLSearchParams(params.toString());
          if (e.target.value) p.set("date", e.target.value);
          else p.delete("date");
          router.push(`${path}?${p.toString()}`);
        }}
      />
    </label>
  );
}
