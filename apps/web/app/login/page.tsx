import { Suspense } from "react";

import { setupState } from "@/lib/setup-state";

import { LoginForm } from "./form";

export default async function LoginPage() {
  const s = await setupState();
  return (
    <main className="flex min-h-screen items-center justify-center bg-brand p-4">
      <Suspense>
        <LoginForm needsSetup={s.kind !== "done"} />
      </Suspense>
    </main>
  );
}
