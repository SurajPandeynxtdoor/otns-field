# Setup guide

This takes about an hour the first time. You need a laptop, a Google or GitHub login, and one Android phone to test with. Everything below is free to start.

There are three pieces:

| Piece | What it is | Where it runs |
|---|---|---|
| **Database** | All data, logins, photos | Supabase (cloud) |
| **Manager dashboard** | Website for you / sales managers | Vercel or Netlify (cloud) |
| **Rep app** | Android app for field reps | Built by Expo (EAS), installed on reps' phones |

---

## 1. Create the database (Supabase) — about 10 minutes

Supabase changes its screens from time to time. If a button below has moved, use the search box at the top of the Supabase dashboard and type the name in **bold**.

### 1.1 Create the project
1. Go to <https://supabase.com> → **Start your project** → sign in with GitHub or Google.
2. Click **New project**.
   - **Name:** `otns-field`
   - **Database password:** click **Generate a password**, then copy it somewhere safe (you will rarely need it).
   - **Region:** **South Asia (Mumbai)**
3. Click **Create new project** and wait 1–2 minutes until the project home page appears.

### 1.2 Create the tables (one paste)
1. In the left sidebar click **SQL Editor**.
2. Click **+ New query** (or the **+** next to the query tabs).
3. Open `supabase/setup.sql` from this repo (on GitHub: open the file → **Copy raw file** button), and paste **everything** into the editor.
4. Click **Run** (bottom right, or Ctrl + Enter).
5. You should see **Success. No rows returned**.

> Run this file **once**. If you run it again you'll see "already exists" errors. That's harmless; nothing breaks.

### 1.3 Stop strangers from signing up
1. Left sidebar → **Authentication** → **Sign In / Providers**.
2. Switch **off** **Allow new users to sign up**, then click **Save changes**.
3. Further down, under **Auth Providers**, check that **Email** is still **Enabled**.

Your reps' and managers' logins are created from the dashboard, which is not affected by this switch.

### 1.4 Copy three values for the website
1. Left sidebar → **Project Settings** (gear icon) → **API Keys**.
   - If you see a **Create new API keys** button, click it first.
2. Copy:
   - **Publishable key** (starts with `sb_publishable_`) — safe to put in the app.
   - **Secret key** (starts with `sb_secret_`; click the eye icon or **Reveal** to see it) — **keep this private**. It only ever goes into Vercel/Netlify.
3. Copy the **Project URL**: click **Connect** at the top of the project page (or **Project Settings → Data API**). It looks like `https://abcd1234.supabase.co`.

That's all you do in Supabase. You do **not** need to create users or run any other SQL: the dashboard's setup page creates your manager account.

---

## 2. Put the dashboard online (Vercel or Netlify)

### Vercel
1. Go to <https://vercel.com>, sign in with GitHub → **Add New… → Project** → import `otns-field`.
2. **Root Directory:** click **Edit** and choose `apps/web`.

### Netlify (alternative)
1. Go to <https://netlify.com> → **Add new project → Import an existing project** → GitHub → `otns-field`.
2. **Base directory:** `apps/web` · **Build command:** `npm run build` · **Publish directory:** `.next`.

### Both: environment variables
Add these four, then deploy:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_SECRET_KEY` | Secret key (private) |
| `REP_EMAIL_DOMAIN` | `rep.onlytruth.app` |

### First-time setup page
1. Open your new website address and add **/setup** to the end, e.g. `https://otns-field.vercel.app/setup`. (The sign-in page also shows a "First time here?" link.)
2. The page checks each step and ticks it off:
   - ✓ **Supabase keys added** — if not, it names the missing variable.
   - ✓ **Database created** — if not, it tells you to run `setup.sql`.
3. Type **your name, email and a password**, click **Create my manager account**. You're signed straight in.
   This page only works while there is no manager yet, so nobody can use it after you.
4. In the dashboard:
   - **Team →** check the distributors, then **Add a rep** (name, mobile, a 6-digit PIN, distributor).
   - **Beats →** create a beat (e.g. "Kothrud"), pick the rep, tick the weekdays it runs.
   - **Catalog →** check names, MRP, PTR, GST and case sizes (the starting ones are samples).

---

## 3. Build the Android app (Expo EAS)

You do this once per release. It builds in Expo's cloud, started from GitHub, so you don't need to install anything.

**One-time setup** (already done for this project):
- `apps/mobile/eas.json` has your Supabase **Project URL** and **Publishable key** (designed to be public; never put the Secret key there).
- GitHub → the repo → **Settings → Secrets and variables → Actions** has three secrets: `EXPO_TOKEN` (expo.dev → Account settings → Access tokens), `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` (the app's signing key; keep your private backup of it, because every update must be signed with the same key or phones refuse to install it).

**Each build:**
1. GitHub → the repo → **Actions** → **Build app** → **Run workflow** → keep `preview` → **Run workflow**.
2. Wait for the green tick (about 3 minutes; the first run also links the app to your Expo account). Its log shows a link to the build on expo.dev.
3. Expo then builds the app (10–30 minutes). Open expo.dev → the **otns-field** project → **Builds** → the newest build.

(Without GitHub: in a terminal, `cd apps/mobile`, `npm install`, `npx eas-cli@latest login`, then `npx eas-cli@latest build -p android --profile preview`. It needs the signing key as `credentials.json` + `credentials/android.jks`, which the workflow shows how to write.)

4. The build page has a link and QR code to an `.apk`. Open it on the rep's phone and install (Android will ask to allow installs from this source).
5. On the phone: sign in with the rep's mobile + PIN → **Punch in** → allow location **"Allow all the time"** → check in at an outlet → punch an order. Then refresh the dashboard.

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

- **Database changes:** a new file appears in `supabase/migrations/`. Run **only that new file** in the SQL Editor (not `setup.sql`, which is for brand-new projects).
- **Dashboard:** push to GitHub; Vercel or Netlify redeploys automatically.
- **App:** change `version` in `apps/mobile/app.json`, then build again (section 3) and share the new APK.

## Running on your laptop (optional)

```bash
cd apps/web && cp .env.example .env.local   # fill in values
npm install && npm run dev                  # http://localhost:3000

cd apps/mobile && cp .env.example .env      # fill in values
npm install && npx expo start               # needs a development build for GPS tracking; see README
```
