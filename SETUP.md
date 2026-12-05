# Setup guide

This takes about an hour the first time. You need a laptop, a Google or GitHub login, and one Android phone to test with. Everything below is free to start.

There are three pieces:

| Piece | What it is | Where it runs |
|---|---|---|
| **Database** | All data, logins, photos | Supabase (cloud) |
| **Manager dashboard** | Website for you / sales managers | Vercel (cloud) |
| **Rep app** | Android app for field reps | Built by Expo (EAS), installed on reps' phones |

---

## 1. Create the database (Supabase)

1. Go to <https://supabase.com>, sign up, and click **New project**.
   - Name: `otns-field`
   - Region: **Mumbai (ap-south-1)** — closest to your reps
   - Set a strong database password and save it somewhere safe.
2. When the project is ready, open **SQL Editor → New query**. Paste in and **Run** each of these files from this repo, **in this order**:
   1. `supabase/migrations/20261205000001_init.sql`
   2. `supabase/migrations/20261205000002_storage.sql`
   3. `supabase/migrations/20261205000003_dashboard.sql`
   4. `supabase/seed.sql` (sample products and two distributors — edit the names and prices first, or fix them later in the dashboard)

   Each should finish with "Success. No rows returned".
3. **Turn off public sign-ups** (important — only you should create logins):
   **Authentication → Sign In / Providers → Email** → switch **off** "Allow new users to sign up". Leave the Email provider itself **on**. Also switch **off** "Confirm email".
4. **Create your manager login:**
   **Authentication → Users → Add user → Create new user** → your email + a password → tick **Auto Confirm User**.
   Then in **SQL Editor** run (with your email):
   ```sql
   update public.profiles
   set role = 'manager', name = 'Abhimanyu Jha'
   where id = (select id from auth.users where email = 'you@example.com');
   ```
5. Copy your keys from **Project Settings → API Keys** (or **Settings → API**):
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **anon / publishable key** — safe to put in the app
   - **service_role / secret key** — **secret**, only goes into Vercel

---

## 2. Put the dashboard online (Vercel)

1. Go to <https://vercel.com>, sign in with GitHub, click **Add New → Project**, and import the `otns-field` repo.
2. Set **Root Directory** to `apps/web`. Framework is detected as Next.js.
3. Under **Environment Variables** add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (secret) |
   | `REP_EMAIL_DOMAIN` | `rep.onlytruth.app` |

4. Click **Deploy**. Open the link, sign in with the manager email from step 1.4.
5. In the dashboard:
   - **Team →** check the distributors, then **Add a rep** (name, mobile, a 6-digit PIN, distributor).
   - **Beats →** create a beat (e.g. "Kothrud"), pick the rep, tick the weekdays it runs.
   - **Catalog →** check names, MRP, PTR, GST and case sizes.

---

## 3. Build the Android app (Expo EAS)

You do this once per release. It builds in Expo's cloud; nothing to install except Node.

1. Install Node.js 22 LTS from <https://nodejs.org>.
2. Create a free account at <https://expo.dev>.
3. Open `apps/mobile/eas.json` and replace the three `env` values in **both** `preview` and `production` with your Project URL and anon key. (The anon key is designed to be public; the database's security rules protect the data.)
4. In a terminal:
   ```bash
   cd apps/mobile
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest init          # links the project to your Expo account, first time only
   npx eas-cli@latest build -p android --profile preview
   ```
5. After ~15 minutes you get a link and QR code to an `.apk`. Open it on the rep's phone and install (Android will ask to allow installs from this source).
6. On the phone: sign in with the rep's mobile + PIN → **Start my day** → allow location **"Allow all the time"** → check in at an outlet → punch an order. Then refresh the dashboard.

### Phone settings reps must change (very important on Xiaomi, Redmi, Oppo, Vivo, Realme, Samsung)

These brands kill background apps to save battery, which stops route tracking. On each rep phone:

- **Settings → Apps → Only Truth Field → Battery → No restrictions / Unrestricted**
- Xiaomi/Redmi: also **Autostart → on**
- Location permission: **Allow all the time**

Check after a day: if a rep's route has big gaps on the dashboard while they were working, this is almost always the cause.

---

## 4. Later: Play Store

Internal APKs are fine for your own team. To publish on Google Play instead:

```bash
npx eas-cli@latest build -p android --profile production
npx eas-cli@latest submit -p android
```

Google requires a **background-location declaration** for this app: a short video showing the "On duty" notification and why you track location (attendance and route verification for employees). Fill this in Play Console → App content → Location permissions.

---

## Updating

- **Database changes:** add a new file in `supabase/migrations/` (never edit old ones once run), then run it in the SQL Editor.
- **Dashboard:** push to GitHub; Vercel redeploys automatically.
- **App:** change `version` in `apps/mobile/app.json`, then build again (step 3.4) and share the new APK.

## Running on your laptop (optional)

```bash
cd apps/web && cp .env.example .env.local   # fill in values
npm install && npm run dev                  # http://localhost:3000

cd apps/mobile && cp .env.example .env      # fill in values
npm install && npx expo start               # needs a development build for GPS tracking; see README
```
