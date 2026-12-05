"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/client";

export function LoginForm({ needsSetup }: { needsSetup: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get("error") === "not-manager" ? "This login is not a manager account. Reps use the mobile app." : "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const sb = supabaseBrowser();
    const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setBusy(false);
      setError(/invalid/i.test(err.message) ? "Email or password is wrong." : err.message);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
      <div>
        <h1 className="text-2xl font-extrabold">Only Truth Field</h1>
        <p className="text-sm text-muted">Manager dashboard</p>
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="pw">Password</label>
        <input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error ? <p className="text-sm font-bold text-bad">{error}</p> : null}
      <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {needsSetup ? (
        <a href="/setup" className="block rounded-xl bg-brand-soft p-3 text-sm font-bold text-brand">
          First time here? No manager account exists yet. Set up the dashboard →
        </a>
      ) : null}
    </form>
  );
}
