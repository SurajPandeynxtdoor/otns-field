// Reads the Supabase settings and cleans up common copy-paste mistakes (quotes, spaces, a
// trailing slash). Used everywhere instead of reading process.env directly.
// NEXT_PUBLIC_ values must be written out in full here so Next.js can bake them into the browser code.

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "").trim();

export const SUPABASE_URL = clean(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
export const SUPABASE_PUBLISHABLE_KEY = clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

/** Problems with the public settings, in plain words. Empty when everything looks right. */
export function publicEnvProblems(): string[] {
  const out: string[] = [];
  if (!SUPABASE_URL) out.push("NEXT_PUBLIC_SUPABASE_URL is missing");
  else if (!/^https?:\/\/[^\s/]+\.[^\s/]+/.test(SUPABASE_URL)) out.push(`NEXT_PUBLIC_SUPABASE_URL should look like https://xxxx.supabase.co (it is "${SUPABASE_URL.slice(0, 40)}")`);
  if (!SUPABASE_PUBLISHABLE_KEY) out.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing");
  else if (SUPABASE_PUBLISHABLE_KEY.startsWith("sb_secret_")) out.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY contains the Secret key; use the Publishable key (sb_publishable_…)");
  return out;
}
