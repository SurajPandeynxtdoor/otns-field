"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/client";

export function LoginForm({ needsSetup, repDomain }: { needsSetup: boolean; repDomain: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get("error") === "not-manager" ? "This login can't open the dashboard. Reps use the mobile app; only sales managers and dashboard staff sign in here." : "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const sb = supabaseBrowser();
    // Sales managers sign in with their mobile number and app PIN, like in the app.
    const digits = email.replace(/\D/g, "");
    const isMobile = !email.includes("@") && digits.length >= 10;
    const login = isMobile ? `${digits.slice(-10)}@${repDomain}` : email.trim();
    const { error: err } = await sb.auth.signInWithPassword({ email: login, password });
    if (err) {
      setBusy(false);
      setError(/invalid/i.test(err.message) ? (isMobile ? "Mobile number or PIN is wrong." : "Email or password is wrong.") : err.message);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
      <div>
        <h1 className="text-2xl font-extrabold">Only Truth Field</h1>
        <p className="text-sm text-muted">Dashboard for managers and sales managers</p>
      </div>
      <div>
        <label className="label" htmlFor="email">Email or mobile number</label>
        <input id="email" className="input" type="text" inputMode="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="pw">Password or PIN</label>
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
