"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Overview"],
  ["/approvals", "Approvals"],
  ["/attendance", "Attendance"],
  ["/orders", "Orders"],
  ["/outlets", "Outlets"],
  ["/beats", "Beats"],
  ["/catalog", "Catalog"],
  ["/team", "Team"],
] as const;

export function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label="Sections">
      {LINKS.map(([href, label]) => {
        const on = href === "/" ? path === "/" || path.startsWith("/rep") : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${on ? "bg-ink text-white" : "text-muted hover:bg-bg"}`}>
            {label}
            {href === "/approvals" && pending > 0 ? <span className="rounded-full bg-brand px-1.5 text-xs text-white">{pending}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
