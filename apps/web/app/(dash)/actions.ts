"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireManager, requireStaff } from "@/lib/auth";
import { type Cell, planImport } from "@/lib/catalog-import";
import { fetchAll } from "@/lib/fetch-all";
import { type ExistingOutlet, type OutletValues, planOutletImport } from "@/lib/outlet-import";
import { type ExistingDistributor, planDistributorImport, planRepImport } from "@/lib/team-import";
import { planTargetImport } from "@/lib/target-import";
import { weekOf } from "@/lib/targets";
import { randomInt } from "node:crypto";
import { ORDER_STATUSES } from "@/lib/format";
import { repEmail, supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

/*
 * Everything the dashboard changes goes through these functions. Each one checks the caller is
 * a manager first; the database's row-level security checks again.
 * They return { ok } or { error } so forms can show a message.
 */

export type Result = { ok?: string; error?: string; pins?: { name: string; phone: string; pin: string }[] } | null;
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
// Marks a login as made by the dashboard. The database switches off any login without it
// (e.g. if public sign-up were ever turned on). Users can't set app_metadata themselves.
const INVITED = { otf_invited: true };
const done = (msg: string, ...paths: string[]): Result => {
  for (const p of paths) revalidatePath(p, "layout");
  return { ok: msg };
};

export async function signOut() {
  const db = await supabaseServer();
  await db.auth.signOut();
  redirect("/login");
}

// ---------- outlets ----------
export async function decideRetailer(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireStaff();
  const id = s(f, "id");
  const decision = s(f, "decision");
  if (decision !== "active" && decision !== "rejected") return { error: "Unknown decision" };
  const { error } = await db.from("retailers").update({ status: decision, reject_reason: decision === "rejected" ? s(f, "reason") || null : null }).eq("id", id);
  if (error) return { error: error.message };
  return done(decision === "active" ? "Approved" : "Rejected", "/");
}

export async function moveOutlet(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  // the outlet's distributor follows the new route when that route has one
  const { data: beat } = await db.from("beats").select("distributor_id").eq("id", s(f, "beat_id")).maybeSingle();
  const patch: { beat_id: string; distributor_id?: string } = { beat_id: s(f, "beat_id") };
  if (beat?.distributor_id) patch.distributor_id = beat.distributor_id;
  const { error } = await db.from("retailers").update(patch).eq("id", s(f, "id"));
  if (error) return { error: error.message };
  return done("Moved", "/outlets");
}

// ---------- orders ----------
export async function setOrderStatus(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireStaff();
  const status = s(f, "status");
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) return { error: "Unknown status" };
  const ids = f.getAll("id").map(String).filter(Boolean);
  if (!ids.length) return { error: "No orders selected" };
  const { error } = await db.from("orders").update({ status }).in("id", ids);
  if (error) return { error: error.message };
  return done(`${ids.length} order${ids.length > 1 ? "s" : ""} updated`, "/orders");
}

// ---------- beats ----------
export async function saveBeat(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const id = s(f, "id");
  const row = {
    name: s(f, "name"),
    rep_id: s(f, "rep_id") || null,
    distributor_id: s(f, "distributor_id") || null,
    days: f.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6),
    active: f.get("active") !== "off",
  };
  if (row.name.length < 2) return { error: "Give the beat a name" };
  const { error } = id ? await db.from("beats").update(row).eq("id", id) : await db.from("beats").insert(row);
  if (error) return { error: error.message };
  return done(id ? "Beat saved" : "Beat created", "/beats");
}

// ---------- catalog ----------
export async function saveProduct(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const id = s(f, "id");
  const n = (k: string) => Number(s(f, k));
  const row = {
    sku: s(f, "sku").toUpperCase(),
    name: s(f, "name"),
    short_name: s(f, "short_name") || s(f, "name").slice(0, 14),
    category: s(f, "category") || "Makhana",
    pack_size: s(f, "pack_size"),
    mrp: n("mrp"),
    ptr: n("ptr"),
    gst_rate: n("gst_rate"),
    case_size: Math.max(1, Math.round(n("case_size"))),
    color: /^#[0-9a-f]{6}$/i.test(s(f, "color")) ? s(f, "color") : "#c8295f",
    sort: Math.round(n("sort")) || 0,
    active: f.get("active") === "on",
    updated_at: new Date().toISOString(),
  };
  if (!row.sku || !row.name || !row.pack_size) return { error: "SKU, name and pack size are required" };
  if ([row.mrp, row.ptr, row.gst_rate].some((x) => !Number.isFinite(x) || x < 0)) return { error: "Prices must be numbers" };
  if (row.ptr * (1 + row.gst_rate / 100) > row.mrp) return { error: "PTR plus GST is above MRP" };
  const { error } = id ? await db.from("products").update(row).eq("id", id) : await db.from("products").insert(row);
  if (error) return { error: error.code === "23505" ? "That SKU already exists" : error.message };
  return done(id ? "Saved" : "Product added", "/catalog");
}

// ---------- team ----------
const PIN = /^\d{6}$/;
const PHONE = /^[6-9]\d{9}$/;

export async function addRep(_: Result, f: FormData): Promise<Result> {
  await requireManager();
  const name = s(f, "name");
  const phone = s(f, "phone");
  const pin = s(f, "pin");
  const distributor_id = s(f, "distributor_id") || null;
  if (name.length < 2) return { error: "Enter the rep's name" };
  if (!PHONE.test(phone)) return { error: "Enter a 10-digit mobile number" };
  if (!PIN.test(pin)) return { error: "PIN must be 6 digits" };
  const admin = supabaseAdmin();
  const { error } = await admin.auth.admin.createUser({
    email: repEmail(phone),
    password: pin,
    email_confirm: true,
    user_metadata: { name, phone, distributor_id },
    app_metadata: INVITED,
  });
  if (error) return { error: /already/i.test(error.message) ? "A login with this mobile number already exists" : error.message };
  return done(`${name} can now sign in with ${phone} and the PIN you set`, "/team");
}

export async function updateRep(_: Result, f: FormData): Promise<Result> {
  const { db, me } = await requireManager();
  const id = s(f, "id");
  const secret = s(f, "pin");
  const active = f.get("active") === "on";
  if (id === me.id && !active) return { error: "You can't switch off your own account" };
  const { data: target } = await db.from("profiles").select("role").eq("id", id).maybeSingle();
  if (!target) return { error: "Person not found" };
  if (target.role !== "rep" && me.role !== "manager" && id !== me.id) return { error: "Only the manager can change dashboard accounts" };
  const isRep = target.role === "rep";
  if (secret && isRep && !PIN.test(secret)) return { error: "PIN must be 6 digits" };
  if (secret && !isRep && secret.length < 8) return { error: "Password must be at least 8 characters" };

  const patch: Record<string, unknown> = { name: s(f, "name"), distributor_id: isRep ? s(f, "distributor_id") || null : null, active };
  if (isRep) {
    const reportsTo = s(f, "reports_to") || null;
    if (reportsTo === id) return { error: "A rep can't report to himself" };
    const tier = s(f, "tier");
    patch.tier = tier === "sales_manager" || tier === "regional_manager" ? tier : "rep";
    patch.reports_to = reportsTo;
  }
  const { error } = await db.from("profiles").update(patch).eq("id", id);
  if (error) return { error: error.message };
  const admin = supabaseAdmin();
  const upd: { password?: string; ban_duration?: string } = { ban_duration: active ? "none" : "876000h" };
  if (secret) upd.password = secret;
  const { error: e2 } = await admin.auth.admin.updateUserById(id, upd);
  if (e2) return { error: e2.message };
  return done(secret ? `Saved, new ${isRep ? "PIN" : "password"} is active` : "Saved", "/team");
}

/** The manager adds a dashboard admin: same access as the manager, except managing admins. */
export async function addAdmin(_: Result, f: FormData): Promise<Result> {
  const { me } = await requireManager();
  if (me.role !== "manager") return { error: "Only the manager can add admins" };
  const name = s(f, "name");
  const email = s(f, "email").toLowerCase();
  const password = s(f, "password");
  if (name.length < 2) return { error: "Enter the admin's name" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email" };
  if (password.length < 8) return { error: "Starting password must be at least 8 characters" };
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name }, app_metadata: INVITED });
  if (error || !data.user) return { error: /already/i.test(error?.message ?? "") ? "A login with this email already exists" : error?.message ?? "Could not create the login" };
  const { error: e2 } = await admin.from("profiles").update({ role: "admin", name }).eq("id", data.user.id);
  if (e2) return { error: `Login created but could not make it an admin: ${e2.message}` };
  return done(`${name} can now sign in to the dashboard with ${email}`, "/team");
}

export async function saveDistributor(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const id = s(f, "id");
  const row = { name: s(f, "name"), city: s(f, "city") || null, phone: s(f, "phone") || null, gstin: s(f, "gstin").toUpperCase() || null, active: f.get("active") !== "off" };
  if (row.name.length < 2) return { error: "Enter the distributor's name" };
  const { error } = id ? await db.from("distributors").update(row).eq("id", id) : await db.from("distributors").insert(row);
  if (error) return { error: error.message };
  return done(id ? "Saved" : "Distributor added", "/team");
}

export async function saveSettings(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const geofence_m = Math.round(Number(s(f, "geofence_m")));
  const ping_interval_s = Math.round(Number(s(f, "ping_interval_s")));
  if (!(geofence_m >= 20 && geofence_m <= 2000)) return { error: "Geofence must be 20–2000 m" };
  if (!(ping_interval_s >= 30 && ping_interval_s <= 1800)) return { error: "GPS interval must be 30–1800 seconds" };
  const { error } = await db.from("settings").update({ geofence_m, ping_interval_s, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) return { error: error.message };
  return done("Settings saved. Reps pick them up at their next sync.", "/team");
}

// ---------- product photos ----------
const PHOTO_BUCKET = "products";

export async function setProductImage(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const id = s(f, "id");
  const sku = s(f, "sku").replace(/[^A-Za-z0-9-]/g, "") || "product";
  const photo = f.get("photo");
  if (!(photo instanceof File) || !photo.size) return { error: "No photo received" };
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) return { error: "Use a JPG, PNG or WebP image" };
  if (photo.size > 3 * 1024 * 1024) return { error: "Photo is over 3 MB" };

  const { data: current } = await db.from("products").select("image_path").eq("id", id).maybeSingle();
  // a new file name each time, so phones and browsers don't keep showing the old photo
  const path = `${sku}-${Date.now()}.${photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg"}`;
  const { error } = await db.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: photo.type, cacheControl: "31536000", upsert: false });
  if (error) return { error: error.message };
  const { error: e2 } = await db.from("products").update({ image_path: path, updated_at: new Date().toISOString() }).eq("id", id);
  if (e2) {
    await db.storage.from(PHOTO_BUCKET).remove([path]);
    return { error: e2.message };
  }
  if (current?.image_path) await db.storage.from(PHOTO_BUCKET).remove([current.image_path]);
  return done("Photo saved. Reps see it at their next sync.", "/catalog");
}

export async function removeProductImage(_: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const id = s(f, "id");
  const { data: current } = await db.from("products").select("image_path").eq("id", id).maybeSingle();
  const { error } = await db.from("products").update({ image_path: null, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: error.message };
  if (current?.image_path) await db.storage.from(PHOTO_BUCKET).remove([current.image_path]);
  return done("Photo removed", "/catalog");
}

// ---------- catalog import from a spreadsheet ----------
/**
 * Saves a spreadsheet upload. The browser sends the raw rows it read from the file; the plan is
 * worked out again here against the catalog as it is now, so the preview can't be tampered with
 * and nothing is lost if someone else edited the catalog meanwhile. Products not in the file are
 * left alone, and rows with problems are skipped.
 */
export async function importProducts(rowsJson: string): Promise<Result> {
  const { db } = await requireManager();
  let rows: Cell[][];
  try {
    rows = JSON.parse(rowsJson);
    if (!Array.isArray(rows) || rows.length > 5000) throw new Error();
  } catch {
    return { error: "Couldn't read the uploaded rows (max 5,000)." };
  }
  const { data: existing, error: e1 } = await db.from("products").select("id, sku, name, short_name, category, pack_size, mrp, ptr, gst_rate, case_size, active, sort");
  if (e1) return { error: e1.message };
  const plan = planImport(rows, (existing ?? []).map((p) => ({ ...p, mrp: Number(p.mrp), ptr: Number(p.ptr), gst_rate: Number(p.gst_rate) })));
  if (plan.error) return { error: plan.error };

  const now = new Date().toISOString();
  const inserts = plan.rows.filter((r) => r.kind === "new").map((r) => ({ ...r.values!, updated_at: now }));
  const updates = plan.rows.filter((r) => r.kind === "update");
  if (inserts.length) {
    const { error } = await db.from("products").insert(inserts);
    if (error) return { error: error.code === "23505" ? "A SKU in the file already exists. Refresh the page and upload again." : error.message };
  }
  let failed = 0;
  for (const r of updates) {
    const values: Partial<typeof r.values> = { ...r.values! };
    delete values.sku; // a matched product keeps its SKU
    const { error } = await db.from("products").update({ ...values, updated_at: now }).eq("id", r.id!);
    if (error) failed++;
  }
  const skipped = plan.rows.filter((r) => r.kind === "error").length;
  const parts = [`${inserts.length} added`, `${updates.length - failed} updated`];
  if (skipped) parts.push(`${skipped} skipped with problems`);
  if (failed) parts.push(`${failed} failed to update`);
  return done(`Import done: ${parts.join(", ")}. Reps get the changes at their next sync.`, "/catalog");
}

// ---------- outlet import from a spreadsheet ----------
/**
 * Saves an outlet-list upload. Like the catalog import, the plan is worked out again here
 * against the live data. Creates missing distributors and routes (beats), gives a route to
 * the matching rep if it has none, then adds or updates outlets (matched by outlet code).
 * Imported outlets are approved straight away; outlets not in the file are left alone.
 */
export async function importOutlets(rowsJson: string): Promise<Result> {
  const { db } = await requireManager();
  let rows: Cell[][];
  try {
    rows = JSON.parse(rowsJson);
    if (!Array.isArray(rows) || rows.length > 20000) throw new Error();
  } catch {
    return { error: "Couldn't read the uploaded rows (max 20,000)." };
  }
  const [outlets, beats, reps, dists] = await Promise.all([
    fetchAll<ExistingOutlet>((a, b) => db.from("retailers").select("id, outlet_code, name, phone, beat_id, distributor_id, area, zone, gstin, status").range(a, b)),
    db.from("beats").select("id, name, rep_id"),
    db.from("profiles").select("id, name").eq("role", "rep").eq("active", true),
    db.from("distributors").select("id, name, code"),
  ]);
  const plan = planOutletImport(rows, { outlets, beats: beats.data ?? [], reps: reps.data ?? [], distributors: dists.data ?? [] });
  if (plan.error) return { error: plan.error };

  // 1. distributors
  const distId = new Map(plan.distributors.filter((d) => d.id).map((d) => [d.key, d.id!]));
  const newDists = plan.distributors.filter((d) => !d.id);
  if (newDists.length) {
    const { data, error } = await db.from("distributors").insert(newDists.map((d) => ({ name: d.name, code: d.code }))).select("id, code, name");
    if (error) return { error: `Couldn't add distributors: ${error.message}` };
    for (const d of newDists) {
      const made = data?.find((x) => (d.code ? x.code === d.code : x.name === d.name));
      if (made) distId.set(d.key, made.id);
    }
  }
  // 2. routes (beats). A route belongs to the distributor of its first outlet row in the file.
  const rk = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
  const routeDist = new Map<string, string>();
  for (const r of plan.rows) {
    const v = r.values;
    if (!v?.route || !v.distKey || routeDist.has(rk(v.route))) continue;
    const id = distId.get(v.distKey);
    if (id) routeDist.set(rk(v.route), id);
  }
  const beatId = new Map(plan.beats.filter((b) => b.id).map((b) => [rk(b.name), b.id!]));
  const newBeats = plan.beats.filter((b) => !b.id);
  if (newBeats.length) {
    const { data, error } = await db.from("beats").insert(newBeats.map((b) => ({ name: b.name, rep_id: b.repId, days: [], distributor_id: routeDist.get(rk(b.name)) ?? null }))).select("id, name");
    if (error) return { error: `Couldn't add routes: ${error.message}` };
    for (const b of data ?? []) beatId.set(b.name.toLowerCase().replace(/[^a-z0-9]/g, ""), b.id);
  }
  for (const b of plan.beats.filter((x) => x.id && x.assignRep && x.repId)) await db.from("beats").update({ rep_id: b.repId }).eq("id", b.id!);
  // existing routes with no distributor yet get the one from the file
  for (const b of plan.beats.filter((x) => x.id && routeDist.has(rk(x.name)))) {
    await db.from("beats").update({ distributor_id: routeDist.get(rk(b.name))! }).eq("id", b.id!).is("distributor_id", null);
  }

  // 3. outlets
  const toRow = (v: OutletValues) => {
    const { route, distKey, ...rest } = v;
    return { ...rest, beat_id: beatId.get(route.toLowerCase().replace(/[^a-z0-9]/g, ""))!, distributor_id: distKey ? distId.get(distKey) ?? null : null };
  };
  const news = plan.rows.filter((r) => r.kind === "new");
  let added = 0;
  let failed = 0;
  for (let i = 0; i < news.length; i += 500) {
    const chunk = news.slice(i, i + 500).map((r) => ({ ...toRow(r.values!), status: "active" }));
    const { error } = await db.from("retailers").insert(chunk);
    if (!error) {
      added += chunk.length;
      continue;
    }
    for (const one of chunk) {
      // one bad row shouldn't stop the rest
      const { error: e1 } = await db.from("retailers").insert(one);
      if (e1) failed++;
      else added++;
    }
  }
  let updated = 0;
  for (const r of plan.rows.filter((x) => x.kind === "update")) {
    const { error } = await db.from("retailers").update(toRow(r.values!)).eq("id", r.id!);
    if (error) failed++;
    else updated++;
  }

  const skipped = plan.rows.filter((r) => r.kind === "error").length;
  const parts = [`${added} outlets added`, `${updated} updated`];
  if (newDists.length) parts.push(`${newDists.length} new distributor${newDists.length > 1 ? "s" : ""}`);
  if (newBeats.length) parts.push(`${newBeats.length} new route${newBeats.length > 1 ? "s" : ""}`);
  if (skipped) parts.push(`${skipped} skipped with problems`);
  if (failed) parts.push(`${failed} failed to save`);
  const tips: string[] = [];
  if (newBeats.length) tips.push("set which weekdays each new route runs on the Beats page");
  if (plan.unknownSalesmen.length) tips.push(`add ${plan.unknownSalesmen.length} salesm${plan.unknownSalesmen.length > 1 ? "en" : "an"} on Team, then give them their routes on Beats`);
  return done(`Import done: ${parts.join(", ")}.${tips.length ? " Next: " + tips.join("; ") + "." : ""}`, "/outlets");
}

// ---------- distributor and salesman imports ----------
const parseRows = (json: string, max: number): Cell[][] | null => {
  try {
    const rows = JSON.parse(json);
    return Array.isArray(rows) && rows.length <= max ? rows : null;
  } catch {
    return null;
  }
};

export async function importDistributors(rowsJson: string): Promise<Result> {
  const { db } = await requireManager();
  const rows = parseRows(rowsJson, 5000);
  if (!rows) return { error: "Couldn't read the uploaded rows (max 5,000)." };
  const { data: existing, error: e0 } = await db.from("distributors").select("id, name, code, city, phone, gstin, active");
  if (e0) return { error: e0.message };
  const plan = planDistributorImport(rows, (existing ?? []) as ExistingDistributor[]);
  if (plan.error) return { error: plan.error };
  const news = plan.rows.filter((r) => r.kind === "new").map((r) => r.values!);
  if (news.length) {
    const { error } = await db.from("distributors").insert(news);
    if (error) return { error: error.code === "23505" ? "A distributor code in the file already exists. Refresh and upload again." : error.message };
  }
  let updated = 0;
  let failed = 0;
  for (const r of plan.rows.filter((x) => x.kind === "update")) {
    const { error } = await db.from("distributors").update(r.values!).eq("id", r.id!);
    if (error) failed++;
    else updated++;
  }
  const skipped = plan.rows.filter((r) => r.kind === "error").length;
  return done(`Import done: ${news.length} distributors added, ${updated} updated${skipped ? `, ${skipped} skipped` : ""}${failed ? `, ${failed} failed` : ""}.`, "/team");
}

/**
 * Salesman upload: creates a login for each new salesman (mobile + PIN; a PIN is generated when
 * the file has none), updates existing ones matched by mobile, and hands them their routes.
 * Generated PINs are returned once so the manager can share them.
 */
export async function importReps(rowsJson: string): Promise<Result> {
  const { db } = await requireManager();
  const rows = parseRows(rowsJson, 2000);
  if (!rows) return { error: "Couldn't read the uploaded rows (max 2,000)." };
  const [people, dists, beats] = await Promise.all([
    db.from("profiles").select("id, name, phone, role, distributor_id, active, tier, reports_to"),
    db.from("distributors").select("id, name, code, city, phone, gstin, active"),
    db.from("beats").select("id, name, rep_id"),
  ]);
  const plan = planRepImport(rows, { people: people.data ?? [], distributors: (dists.data ?? []) as ExistingDistributor[], beats: beats.data ?? [] });
  if (plan.error) return { error: plan.error };
  const admin = supabaseAdmin();
  const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

  // distributors named in the file that don't exist yet
  const distId = new Map(plan.distributors.filter((d) => d.id).map((d) => [d.key, d.id!]));
  for (const d of plan.distributors.filter((x) => !x.id)) {
    const { data, error } = await db.from("distributors").insert({ name: d.name, code: d.code }).select("id").single();
    if (error) return { error: `Couldn't add distributor ${d.name}: ${error.message}` };
    distId.set(d.key, data.id);
  }

  const pins: { name: string; phone: string; pin: string }[] = [];
  const repIdByLine = new Map<number, string>();
  let added = 0;
  let updated = 0;
  const failures: string[] = [];

  for (const r of plan.rows.filter((x) => x.kind === "new" && !x.values?.sameAs)) {
    const v = r.values!;
    const pin = v.pin ?? String(randomInt(100000, 1000000));
    const { data, error } = await admin.auth.admin.createUser({
      email: repEmail(v.phone),
      password: pin,
      email_confirm: true,
      user_metadata: { name: v.name, phone: v.phone, distributor_id: v.distKey ? distId.get(v.distKey) ?? "" : "" },
      app_metadata: INVITED,
    });
    if (error || !data.user) {
      failures.push(`${v.name}: ${/already/i.test(error?.message ?? "") ? "a login with this mobile already exists" : error?.message}`);
      continue;
    }
    if (!v.active) {
      await db.from("profiles").update({ active: false }).eq("id", data.user.id);
      await admin.auth.admin.updateUserById(data.user.id, { ban_duration: "876000h" });
    }
    repIdByLine.set(r.line, data.user.id);
    if (!v.pin) pins.push({ name: v.name, phone: v.phone, pin });
    added++;
  }

  for (const r of plan.rows.filter((x) => (x.kind === "update" || x.kind === "same") && !x.values?.sameAs)) {
    repIdByLine.set(r.line, r.id!);
    if (r.kind === "same") continue;
    const v = r.values!;
    const patch: { name: string; active: boolean; distributor_id?: string } = { name: v.name, active: v.active };
    if (v.distKey && distId.get(v.distKey)) patch.distributor_id = distId.get(v.distKey)!;
    const { error } = await db.from("profiles").update(patch).eq("id", r.id!);
    if (error) {
      failures.push(`${v.name}: ${error.message}`);
      continue;
    }
    const auth: { password?: string; ban_duration: string } = { ban_duration: v.active ? "none" : "876000h" };
    if (v.pin) auth.password = v.pin;
    const { error: e2 } = await admin.auth.admin.updateUserById(r.id!, auth);
    if (e2) failures.push(`${v.name}: ${e2.message}`);
    else updated++;
  }

  // sales managers and who reports to whom (needs everyone's id, so after the logins exist)
  const idByPhone = new Map((people.data ?? []).filter((p) => p.phone).map((p) => [p.phone as string, p.id]));
  for (const r of plan.rows) if (r.values && repIdByLine.has(r.line)) idByPhone.set(r.values.phone, repIdByLine.get(r.line)!);
  for (const r of plan.rows.filter((x) => x.kind !== "error" && x.values && !x.values.sameAs && repIdByLine.has(x.line))) {
    const v = r.values!;
    const patch: { tier?: string; reports_to?: string | null } = {};
    if (v.tier !== null) patch.tier = v.tier;
    const up = plan.promote.find((x) => x.phone === v.phone);
    if (up) patch.tier = up.tier;
    if (v.reportsTo !== null) patch.reports_to = v.reportsTo ? idByPhone.get(v.reportsTo) ?? null : null;
    if (Object.keys(patch).length) {
      const { error } = await db.from("profiles").update(patch).eq("id", repIdByLine.get(r.line)!);
      if (error) failures.push(`${v.name}: ${error.message}`);
    }
  }
  for (const { phone: ph, tier } of plan.promote) {
    if (plan.rows.some((r) => r.values?.phone === ph && repIdByLine.has(r.line))) continue; // done above
    if (idByPhone.get(ph)) await db.from("profiles").update({ tier }).eq("id", idByPhone.get(ph)!);
  }

  // routes → beats; each route also belongs to the distributor on its row
  let routesNew = 0;
  let routesSet = 0;
  for (const rt of plan.routes) {
    const repId = repIdByLine.get(rt.toLine);
    if (!repId) continue;
    const patch: { rep_id: string; distributor_id?: string } = { rep_id: repId };
    if (rt.distKey && distId.get(rt.distKey)) patch.distributor_id = distId.get(rt.distKey)!;
    if (rt.id) {
      const { error } = await db.from("beats").update(patch).eq("id", rt.id);
      if (!error) routesSet++;
    } else {
      const existing = (beats.data ?? []).find((b) => k(b.name) === k(rt.name));
      const { error } = existing ? await db.from("beats").update(patch).eq("id", existing.id) : await db.from("beats").insert({ name: rt.name, days: [], ...patch });
      if (!error) {
        if (existing) routesSet++;
        else routesNew++;
      }
    }
  }

  const skipped = plan.rows.filter((r) => r.kind === "error").length;
  const parts = [`${added} salesmen added`, `${updated} updated`];
  if (routesNew || routesSet) parts.push(`${routesNew + routesSet} routes assigned${routesNew ? ` (${routesNew} new)` : ""}`);
  if (skipped) parts.push(`${skipped} skipped`);
  if (failures.length) parts.push(`${failures.length} failed (${failures.slice(0, 3).join("; ")}${failures.length > 3 ? "…" : ""})`);
  const res = done(`Import done: ${parts.join(", ")}.${routesNew ? " Set weekdays for new routes on Beats." : ""}`, "/team");
  return pins.length ? { ...res, pins } : res;
}

// ---------- weekly targets ----------

/** Saves an uploaded target sheet (see lib/target-import.ts). Manager and admins only. */
export async function importTargets(rowsJson: string, defaultWeek: string): Promise<Result> {
  const { db } = await requireManager();
  const rows = parseRows(rowsJson, 20000);
  if (!rows) return { error: "Couldn't read the uploaded rows (max 20,000)." };
  const week = weekOf(/^\d{4}-\d{2}-\d{2}$/.test(defaultWeek) ? defaultWeek : undefined);
  const [people, products] = await Promise.all([
    db.from("profiles").select("id, name, phone").eq("role", "rep"),
    db.from("products").select("id, sku, name, short_name, case_size, ptr"),
  ]);
  if (people.error || products.error) return { error: (people.error ?? products.error)!.message };
  const plan = planTargetImport(rows, { people: people.data ?? [], products: products.data ?? [], existing: [], defaultWeek: week });
  if (plan.error) return { error: plan.error };
  const items = plan.rows.filter((r) => r.values).map((r) => r.values!);
  if (!items.length) return { error: "Nothing to save: every row was skipped." };
  for (let i = 0; i < items.length; i += 500) {
    const { error } = await db.rpc("set_targets", { p: items.slice(i, i + 500) });
    if (error) return { error: error.message };
  }
  const skipped = plan.rows.filter((r) => r.kind === "error").length;
  return done(`Saved ${items.length} target${items.length === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} row${skipped === 1 ? "" : "s"}` : ""}.`, "/targets");
}

/** Copies last week's targets into this week, for people who have none yet. */
export async function copyTargets(_prev: Result, f: FormData): Promise<Result> {
  const { db } = await requireManager();
  const to = weekOf(s(f, "week") || undefined);
  const from = weekOf(new Date(new Date(to + "T00:00:00Z").getTime() - 7 * 86400000).toISOString().slice(0, 10));
  const { data, error } = await db.rpc("copy_targets", { p_from: from, p_to: to, p_replace: false });
  if (error) return { error: error.message };
  return done(data ? `Copied ${data} target${data === 1 ? "" : "s"} from the week of ${from}.` : `Nothing copied: no targets in the week of ${from}, or everyone already has targets this week.`, "/targets");
}
