import { STATUS_LABEL } from "@/lib/format";

const TONE: Record<string, string> = {
  placed: "bg-brand-soft text-brand",
  accepted: "bg-ok-soft text-ok",
  dispatched: "bg-warn-soft text-warn",
  delivered: "bg-ok-soft text-ok",
  rejected: "bg-bad-soft text-bad",
  cancelled: "bg-bad-soft text-bad",
  pending: "bg-warn-soft text-warn",
  active: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  ok: "bg-ok-soft text-ok",
  muted: "bg-bg text-muted",
};

export function Pill({ kind, children }: { kind: string; children?: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[kind] ?? TONE.muted}`}>{children ?? STATUS_LABEL[kind] ?? kind}</span>;
}

export function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="text-sm text-muted">{label}</div>
      <div className="my-1 text-3xl font-extrabold tabular-nums">{value}</div>
      {sub ? <div className="text-sm text-muted">{sub}</div> : null}
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-balance text-3xl font-extrabold leading-tight">{title}</h1>
        {sub ? <p className="mt-1 text-sm text-muted">{sub}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="card text-muted">{children}</p>;
}
