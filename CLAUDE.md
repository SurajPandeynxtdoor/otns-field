# Notes for Claude Code

The owner (Abhi) is not a developer and extends this with Claude Code. Explain changes in plain language, keep changes small, and always tell him which setup step (SQL to run, app rebuild, Vercel redeploy) a change needs.

## Project

Monorepo, no shared package: `apps/mobile` (Expo SDK 58 rep app), `apps/web` (Next.js 16 manager dashboard), `supabase/` (Postgres schema). Read `README.md` for features and `SETUP.md` for deployment.

## Rules

- **Expo and Next.js here are newer than your training data.** Before touching Expo APIs read `apps/mobile/AGENTS.md`; before touching Next.js read `apps/web/AGENTS.md` and the docs in `apps/web/node_modules/next/dist/docs/`. Notably: Next.js middleware is `proxy.ts`; Cache Components is deliberately **off** in `next.config.ts`.
- Add Expo packages with `npx expo install <pkg>` (if offline errors: `EXPO_OFFLINE=1 npx expo install <pkg>`).
- **Database:** never edit a migration that has already been run. Add a new file `supabase/migrations/<timestamp>_<name>.sql`, run `bash supabase/make-setup.sh` to regenerate `supabase/setup.sql` (the one-paste file for new projects), and tell Abhi to run **only the new migration** in the Supabase SQL Editor. Every new table needs RLS enabled and policies; reps see only their own data, managers see everything (`public.is_manager()`).
- Roles: `manager` (one owner, created on `/setup`, which works only while no manager exists), `admin` (dashboard staff, added by the manager on Team; same dashboard access but can't change roles or the manager's account, enforced by the `profiles_guard` trigger), `rep` (mobile app). Reps have a `tier`: `rep`, `sales_manager` or `regional_manager` (`team_lead` is kept in step by a trigger: true for both manager levels), and `reports_to` (rep → sales manager → regional manager; loops are refused). Managers of both levels use the app like any rep, and can also sign in to the dashboard (mobile + PIN) where they see themselves and everyone below them, any number of levels down (`public.my_team_ids()`; dashboard pages use `requireStaff()` and its `scope`, manager-only pages use `requireManager()`). They can change only the status of their people's outlets and orders (guard triggers put other columns back). Reps log in as `<mobile>@<REP_EMAIL_DOMAIN>` with a 6-digit PIN as password. Logins are created only by the dashboard (`addRep` in `apps/web/app/(dash)/actions.ts`) using the Supabase secret key (`SUPABASE_SECRET_KEY`), which must never reach the mobile app or client components.
- Times are stored in UTC; the working day is India time (`istDate()` helpers in both apps, `public.ist_date()` in SQL).
- Supabase returns max 1000 rows per request; use `fetchAll()` in the web app for anything that can grow.

## Mobile app data flow

`src/lib/store.ts` is the heart: actions update local state immediately and push an entry onto `outbox`; `sync()` sends entries in order (ids are generated on the phone so retries are safe), then `pull()` refreshes. Orders go through the `submit_order` database function, which re-prices from the catalog. Background GPS runs in `src/lib/location.ts` (task defined at module top level, imported first in `src/app/_layout.tsx`) and buffers points in AsyncStorage.

## Checks (run before saying something is done)

```bash
cd apps/mobile && npx tsc --noEmit && npx expo lint
cd apps/web && npx eslint . && npm run build   # needs NEXT_PUBLIC_SUPABASE_URL/PUBLISHABLE_KEY set, any value works for build
```

SQL changes: run the tests in `supabase/tests/` against a local Postgres 16 (instructions in its README) and add a check for anything new.
