"use client";

import { useActionState } from "react";

import type { Result } from "@/app/(dash)/actions";

/** A <form> wired to a server action that shows "Saved" or the error under the fields. */
export function ActionForm({
  action,
  children,
  className,
  confirm: confirmText,
}: {
  action: (prev: Result, f: FormData) => Promise<Result>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form
      action={run}
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}>
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {state?.error ? <p className="mt-2 basis-full text-sm font-bold text-bad" role="alert">{state.error}</p> : null}
      {state?.ok ? <p className="mt-2 basis-full text-sm font-bold text-ok" role="status">{state.ok}</p> : null}
    </form>
  );
}
