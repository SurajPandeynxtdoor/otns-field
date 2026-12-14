"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Overview", true],
  ["/approvals", "Approvals", true],
  ["/attendance", "Attendance", true],
  ["/targets", "Targets", true],
  ["/orders", "Orders", true],
  ["/outlets", "Outlets", true],
  ["/beats", "Beats", false],
  ["/catalog", "Catalog", false],
  ["/team", "Team", false],
] as const; // third value: shown to sales managers (who see only their own team)

export function Nav({ pending, scope }: { pending: number; scope: "all" | "team" }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label="Sections">
      {LINKS.filter(([, , team]) => scope === "all" || team).map(([href, label]) => {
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
