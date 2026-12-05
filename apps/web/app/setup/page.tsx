import Link from "next/link";

import { setupState } from "@/lib/setup-state";

import { SetupForm } from "./form";

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-extrabold ${done ? "bg-ok text-white" : "bg-brand-soft text-brand"}`}>{done ? "✓" : n}</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        {children ? <div className="mt-1 text-sm text-muted">{children}</div> : null}
      </div>
    </li>
  );
}

export default async function SetupPage() {
  const s = await setupState();
  const envOk = s.kind !== "missing-env";
  const dbOk = s.kind === "needs-manager" || s.kind === "done";

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand p-4">
      <div className="card w-full max-w-md space-y-5 p-6">
        <div>
          <h1 className="text-2xl font-extrabold">Set up Only Truth Field</h1>
          <p className="text-sm text-muted">One-time setup. This page checks each step for you.</p>
        </div>
        <ol className="space-y-4">
          <Step n={1} title="Supabase keys added to the website" done={envOk}>
            {s.kind === "missing-env" ? (
              <>
                Fix in Vercel or Netlify → Environment variables (no quotes or spaces), then redeploy with &quot;Clear cache&quot;:
                <ul className="mt-1 list-disc pl-5 font-bold text-bad">
                  {s.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </Step>
          <Step n={2} title="Database created (setup.sql run once)" done={dbOk}>
            {s.kind === "unreachable" ? (
              <>
                Can&apos;t connect to Supabase. Check that <b>NEXT_PUBLIC_SUPABASE_URL</b> is the Project URL and <b>SUPABASE_SECRET_KEY</b> is the Secret key (starts with sb_secret_), then redeploy.
                <span className="mt-1 block break-words text-xs">Details: {s.detail}</span>
              </>
            ) : null}
            {s.kind === "no-database" ? (
              <>
                Supabase answered, but the tables aren&apos;t there yet. Open Supabase → SQL Editor, paste all of <b>supabase/setup.sql</b>, click Run, then reload this page.
                <span className="mt-1 block break-words text-xs">Details: {s.detail}</span>
              </>
            ) : null}
          </Step>
          <Step n={3} title="Your manager account" done={s.kind === "done"} />
        </ol>

        {s.kind === "needs-manager" ? <SetupForm /> : null}
        {s.kind === "done" ? (
          <div className="space-y-3">
            <p className="text-sm">Setup is finished. Add more managers or reps from the dashboard&apos;s Team page.</p>
            <Link href="/login" className="btn btn-primary w-full">Go to sign in</Link>
          </div>
        ) : null}
      </div>
    </main>
  );
}
