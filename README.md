# Only Truth Field

Field-force app for **Only Truth No Secrets** (NXT Door Retail Pvt Ltd): rep attendance and GPS route tracking, outlet onboarding, order punching, and a manager dashboard.

**First time? Follow [SETUP.md](SETUP.md).**

## What's in phase 1

**Rep Android app** (`apps/mobile`, Expo / React Native)
- Sign in with mobile number + 6-digit PIN
- Punch in / punch out (attendance) with GPS, compulsory before using the app; route recorded in the background while on duty; kilometres for the day worked out at punch-out (jitter and GPS glitches ignored)
- Daily timeline per salesman on the dashboard (punch-in, travel legs with km, visits and orders, new outlets, GPS gaps, punch-out) and an Attendance report with hours and km (CSV)
- Today's beat and outlet list; check-in with geofence (default 100 m) and fake-GPS detection
- Shelf photo, order punch (units or cases, GST totals), or "no order" with a reason
- Add new outlet with storefront photo and GPS → goes to manager for approval
- Catalog with retailer margin; order history with status
- **Works offline**: everything is saved on the phone and sent when signal returns

**Manager dashboard** (`apps/web`, Next.js)
- Overview: reps on field, visits vs plan, productive calls, order value, live route map, alerts (geofence, fake GPS, not started, approvals)
- Per-rep day view: route, visit timeline, time spent, photos
- Approvals for new outlets; outlet list with search and beat moves
- Orders with filters, bulk status updates, and a CSV download to send to distributors
- Beats (rep + weekdays), catalog and prices, team (add reps, reset PINs, switch off), distributors, tracking settings
- Catalog import: upload an .xlsx/.csv (your GT SKU sheet works as is) to add products or update prices, with a preview before saving; download the catalog as a CSV template
- Outlet import: upload your outlet list (Area, Zone, DistCode, DistName, Outlet code, Route, Salesman, Mobile number, GST) to add/update outlets, create routes and distributors; imported outlets get their GPS location from the first check-in
- Team uploads: distributor list (DistCode, DistName, City, Phone, GSTIN) and salesman list (Salesman, Mobile, PIN, DistCode/DistName, Route); new salesmen get logins, missing PINs are generated and shown once
- Weekly targets (week starts Monday): SKU-wise cases and a total ₹ target per person, set on the dashboard's Targets page by spreadsheet upload (or copied from last week). Only delivered orders count. Managers' figures add up everyone below them. Reps see their own target on the app's Today screen and a Targets screen; sales managers and RSMs also see each person in their team
- Three levels of field staff: sales rep → sales manager → regional manager (Level and Reports to on Team, or `Level` / `Reports to` in the salesman upload). Managers work in the app like any rep and also sign in to the dashboard with mobile + PIN, seeing only the people below them (live map, timelines, attendance, orders, outlets); they can approve or reject those people's new outlets and update their orders
- One salesman, several distributors/towns: each route (beat) belongs to a distributor, and orders go to the outlet's distributor, else its route's. In the salesman upload, repeat a salesman's row once per distributor with that distributor's routes
- Dashboard admins: the manager can add any number of admins with full dashboard access (only the manager can manage admins)

**Phase 2 ideas** (not built yet): distributor login and order console, WhatsApp order confirmations, invoices, Tally/ERP sync, targets and incentives, schemes.

## Layout

```
apps/mobile/      Rep app (Expo SDK 58, expo-router, TypeScript)
  src/app/        Screens (each file is a route)
  src/lib/        store.ts (offline data + sync), location.ts (GPS), supabase.ts, ui.tsx
apps/web/         Manager dashboard (Next.js 16, Tailwind, Supabase SSR)
  app/(dash)/     Pages; actions.ts holds every change the dashboard makes
  lib/            Supabase clients, auth guard, helpers
supabase/
  setup.sql       One-paste setup for a new project (generated, don't edit)
  migrations/     Database schema, security rules, functions (source of truth)
  seed.sql        Sample products and distributors
  tests/          Local SQL checks for the security rules
```

## Checks before committing

```bash
cd apps/mobile && npx tsc --noEmit && npx expo lint
cd apps/web && npx eslint . && npm run build
```
