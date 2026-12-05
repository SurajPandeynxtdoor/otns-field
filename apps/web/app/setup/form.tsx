"use client";

import { useActionState } from "react";

import { createFirstManager } from "./actions";

export function SetupForm() {
  const [state, run, pending] = useActionState(createFirstManager, null);
  return (
    <form action={run} className="space-y-4">
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input id="name" name="name" required className="input" autoComplete="name" placeholder="Abhimanyu Jha" />
      </div>
      <div>
        <label className="label" htmlFor="email">Email (you&apos;ll sign in with this)</label>
        <input id="email" name="email" type="email" required className="input" autoComplete="email" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password (8+ characters)</label>
        <input id="password" name="password" type="password" required minLength={8} className="input" autoComplete="new-password" />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Type the password again</label>
        <input id="confirm" name="confirm" type="password" required minLength={8} className="input" autoComplete="new-password" />
      </div>
      {state?.error ? <p className="text-sm font-bold text-bad" role="alert">{state.error}</p> : null}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Setting up…" : "Create my manager account"}</button>
    </form>
  );
}
