import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { File, Paths } from 'expo-file-system';
import * as Location from 'expo-location';
import { Alert } from 'react-native';
import { create } from 'zustand';

import { PHOTO_BUCKET, productImageUrl } from './config';
import { haversineM, istDate, orderTotals } from './format';
import { bufferPings, currentPosition, ensureLocationPermission, flushPings, startTracking, stopTracking, toPing } from './location';
import { supabase } from './supabase';
import type { Attendance, Beat, Op, Order, OrderLine, Product, Profile, QueuedOp, Retailer, Settings, Visit } from './types';
import { type Person, type ProgressRow, weekOf } from './targets';

/*
 * Offline-first app state.
 *
 * Every action updates the screen straight away and adds an entry to `outbox`. `sync()` sends
 * the outbox to Supabase in order and then pulls fresh data. Ids are created on the phone, so
 * sending the same entry twice is harmless. Entries the server rejects 3 times move to
 * `failed` so they never block the queue; the Today screen shows them.
 */

interface Data {
  me: Profile | null;
  settings: Settings;
  products: Product[];
  beats: Beat[];
  retailers: Retailer[];
  attendance: Attendance | null;
  visits: Visit[];
  orders: Order[];
  outbox: QueuedOp[];
  failed: QueuedOp[];
  lastSync: string | null;
  /** This week's targets: own figures, and for managers everyone below them (from target_progress). */
  targets: { week: string; rows: ProgressRow[]; people: Person[] } | null;
}

interface State extends Data {
  hydrated: boolean;
  syncing: boolean;
  syncError: string | null;
  hydrate(): Promise<void>;
  clear(): Promise<void>;
  sync(): Promise<void>;
  pull(): Promise<void>;
  startDay(): Promise<void>;
  endDay(): Promise<void>;
  checkIn(retailerId: string): Promise<Visit | null>;
  attachPhoto(visitId: string, uri: string): Promise<void>;
  placeOrder(retailerId: string, cart: Record<string, number>, note: string): Order | null;
  noOrder(reason: string): void;
  addRetailer(f: NewRetailer, photoUri: string | null): Retailer | null;
  dismissFailed(qid: string): void;
}

export interface NewRetailer {
  name: string;
  owner_name: string;
  phone: string;
  outlet_type: string;
  beat_id: string;
  address: string;
  pincode: string;
  gstin: string;
  lat: number;
  lng: number;
}

const KEY = 'otf-state-v1';
const EMPTY: Data = {
  me: null,
  settings: { geofence_m: 100, ping_interval_s: 120 },
  products: [],
  beats: [],
  retailers: [],
  attendance: null,
  visits: [],
  orders: [],
  outbox: [],
  failed: [],
  lastSync: null,
  targets: null,
};
const DATA_KEYS = Object.keys(EMPTY) as (keyof Data)[];

// ---------- selectors ----------
export const todayAttendance = (s: Data) => (s.attendance && s.attendance.work_date === istDate() ? s.attendance : null);
export const todayVisits = (s: Data) => s.visits.filter((v) => v.work_date === istDate());
export const activeVisit = (s: Data) => todayVisits(s).find((v) => !v.checkout_at) ?? null;

const num = (x: unknown) => Number(x) || 0;
const isNetworkError = (e: { code?: string; message?: string } | null) =>
  !!e && (!e.code || /network|fetch|timeout|abort/i.test(e.message ?? ''));

async function savePhoto(uri: string, name: string): Promise<string> {
  const src = new File(uri);
  const dest = new File(Paths.document, name);
  if (dest.exists) dest.delete();
  await src.copy(dest);
  return dest.uri;
}

type OpResult = { ok: true } | { ok: false; network: boolean; error: string };

async function runOp(op: Op, set: (p: Partial<State>) => void, get: () => State): Promise<OpResult> {
  const fail = (e: { code?: string; message?: string }): OpResult => ({ ok: false, network: isNetworkError(e), error: e.message ?? 'Unknown error' });
  try {
    switch (op.kind) {
      case 'attendance': {
        const { error } = await supabase.from('attendance').upsert(op.row, { onConflict: 'rep_id,work_date' });
        return error ? fail(error) : { ok: true };
      }
      case 'visit': {
        const { distance_m: _d, outside_geofence: _o, ...row } = op.row;
        const { error } = await supabase.from('visits').upsert(row);
        return error ? fail(error) : { ok: true };
      }
      case 'retailer': {
        const { error } = await supabase.from('retailers').insert(op.row);
        if (error && error.code === '23505' && /pkey/.test(error.message)) return { ok: true }; // already sent earlier
        if (error) return fail(error);
        set({ retailers: get().retailers.map((r) => (r.id === op.row.id ? { ...r, _local: false } : r)) });
        return { ok: true };
      }
      case 'order': {
        const { data, error } = await supabase.rpc('submit_order', { p: op.payload });
        if (error) return fail(error);
        const o = data as { id: string; order_no: string; subtotal: number; tax: number; total: number; status: Order['status'] };
        set({
          orders: get().orders.map((x) =>
            x.id === o.id ? { ...x, order_no: o.order_no, subtotal: num(o.subtotal), tax: num(o.tax), total: num(o.total), status: o.status, _local: false } : x,
          ),
        });
        return { ok: true };
      }
      case 'photo': {
        const f = new File(op.localUri);
        if (!f.exists) return { ok: true }; // nothing left to send
        const bytes = await f.bytes();
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(op.path, bytes, { contentType: 'image/jpeg', upsert: true });
        if (error) return { ok: false, network: /network|fetch/i.test(error.message), error: error.message };
        try {
          f.delete();
        } catch {}
        return { ok: true };
      }
    }
  } catch (e) {
    return { ok: false, network: true, error: e instanceof Error ? e.message : String(e) };
  }
}

export const useApp = create<State>((set, get) => {
  const enqueue = (op: Op) => {
    set((s) => ({ outbox: [...s.outbox, { qid: randomUUID(), op, attempts: 0 }] }));
    void get().sync();
  };
  const saveVisit = (v: Visit) => {
    set((s) => ({ visits: s.visits.some((x) => x.id === v.id) ? s.visits.map((x) => (x.id === v.id ? v : x)) : [...s.visits, v] }));
    enqueue({ kind: 'visit', row: v });
  };
  const checkout = (patch: Partial<Visit>) => {
    const v = activeVisit(get());
    if (!v) return;
    saveVisit({ ...v, ...patch, checkout_at: new Date().toISOString() });
  };

  return {
    ...EMPTY,
    hydrated: false,
    syncing: false,
    syncError: null,

    async hydrate() {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) set({ ...EMPTY, ...JSON.parse(raw) });
      } catch {}
      set({ hydrated: true });
    },

    async clear() {
      await stopTracking().catch(() => {});
      set({ ...EMPTY });
      await AsyncStorage.removeItem(KEY);
    },

    async sync() {
      if (get().syncing) return;
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) return;
      set({ syncing: true, syncError: null });
      try {
        // send GPS points first, so the day's kilometres worked out at punch-out include them
        await flushPings().catch(() => {});
        for (;;) {
          const q = get().outbox[0];
          if (!q) break;
          const res = await runOp(q.op, set, get);
          if (res.ok) {
            set((s) => ({ outbox: s.outbox.filter((x) => x.qid !== q.qid) }));
            continue;
          }
          if (res.network) {
            set({ syncError: 'No internet. Your work is saved on the phone and will send automatically.' });
            break;
          }
          const attempts = q.attempts + 1;
          if (attempts >= 3) {
            set((s) => ({ outbox: s.outbox.filter((x) => x.qid !== q.qid), failed: [...s.failed, { ...q, attempts, error: res.error }] }));
          } else {
            set((s) => ({ outbox: s.outbox.map((x) => (x.qid === q.qid ? { ...x, attempts, error: res.error } : x)) }));
            set({ syncError: res.error });
            break;
          }
        }
        await flushPings().catch(() => {});
        if (get().outbox.length === 0) await get().pull();
      } catch (e) {
        set({ syncError: e instanceof Error ? e.message : String(e) });
      } finally {
        set({ syncing: false });
      }
      // keep GPS tracking in step with attendance (e.g. after a phone restart or a new day)
      const att = todayAttendance(get());
      try {
        if (att && !att.ended_at) {
          const bg = await Location.getBackgroundPermissionsAsync();
          if (bg.status === 'granted') await startTracking(get().settings.ping_interval_s);
        } else await stopTracking();
      } catch {}
    },

    async pull() {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id;
      if (!uid) return;
      const today = istDate();
      const since = istDate(new Date(Date.now() - 30 * 86400_000));

      const [me, settings, products, beats] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).single(),
        supabase.from('settings').select('geofence_m, ping_interval_s').maybeSingle(),
        supabase.from('products').select('*').order('sort'),
        supabase.from('beats').select('*').eq('rep_id', uid).eq('active', true).order('name'),
      ]);
      if (me.error) throw me.error;
      const beatIds = (beats.data ?? []).map((b) => b.id);
      const retailerFilter = beatIds.length ? `beat_id.in.(${beatIds.join(',')}),created_by.eq.${uid}` : `created_by.eq.${uid}`;

      const [retailers, att, visits, orders] = await Promise.all([
        supabase.from('retailers').select('*').or(retailerFilter).neq('status', 'rejected').order('name'),
        supabase.from('attendance').select('*').eq('rep_id', uid).eq('work_date', today).maybeSingle(),
        supabase.from('visits').select('*').eq('rep_id', uid).eq('work_date', today).order('checkin_at'),
        supabase.from('orders').select('*, order_items(*)').eq('rep_id', uid).gte('order_date', since).order('placed_at', { ascending: false }),
      ]);
      for (const r of [retailers, att, visits, orders, products, beats]) if (r.error) throw r.error;

      const s = get();
      const serverRetailers = (retailers.data ?? []).map((r) => ({ ...r, lat: r.lat == null ? null : num(r.lat), lng: r.lng == null ? null : num(r.lng) })) as Retailer[];
      const localOnly = s.retailers.filter((r) => r._local && !serverRetailers.some((x) => x.id === r.id));
      const serverOrders: Order[] = (orders.data ?? []).map((o) => ({
        id: o.id,
        order_no: o.order_no,
        retailer_id: o.retailer_id,
        order_date: o.order_date,
        placed_at: o.placed_at,
        status: o.status,
        subtotal: num(o.subtotal),
        tax: num(o.tax),
        total: num(o.total),
        note: o.note,
        items: (o.order_items ?? []).map((i: OrderLine) => ({ ...i, qty: num(i.qty), ptr: num(i.ptr), gst_rate: num(i.gst_rate) })),
      }));
      const localOrders = s.orders.filter((o) => o._local && !serverOrders.some((x) => x.id === o.id));

      set({
        me: me.data as Profile,
        settings: settings.data ? { geofence_m: num(settings.data.geofence_m), ping_interval_s: num(settings.data.ping_interval_s) } : s.settings,
        products: (products.data ?? []).map((p) => ({ ...p, mrp: num(p.mrp), ptr: num(p.ptr), gst_rate: num(p.gst_rate) })) as Product[],
        beats: (beats.data ?? []) as Beat[],
        retailers: [...serverRetailers, ...localOnly],
        attendance: (att.data as Attendance) ?? (s.attendance?.work_date === today ? s.attendance : null),
        visits: ((visits.data ?? []) as Visit[]).map((v) => ({ ...v, lat: num(v.lat), lng: num(v.lng) })),
        orders: [...localOrders, ...serverOrders],
        lastSync: new Date().toISOString(),
      });
      // this week's targets (a failure here shouldn't stop the rest of the app syncing)
      try {
        const week = weekOf(today);
        const lead = (me.data as Profile).tier === 'sales_manager' || (me.data as Profile).tier === 'regional_manager';
        const [prog, people] = await Promise.all([
          supabase.rpc('target_progress', { p_week: week }),
          lead
            ? supabase.from('profiles').select('id, name, tier, reports_to, active').eq('role', 'rep')
            : Promise.resolve({ data: [{ id: uid, name: (me.data as Profile).name, tier: 'rep', reports_to: null, active: true }], error: null }),
        ]);
        if (!prog.error && !people.error) set({ targets: { week, rows: (prog.data ?? []) as ProgressRow[], people: (people.data ?? []) as Person[] } });
      } catch {}
      // download product photos now, so the catalog shows them later without signal
      const urls = get().products.map((p) => productImageUrl(p.image_path)).filter((u): u is string => !!u);
      if (urls.length) Image.prefetch(urls, 'disk').catch(() => {});
    },

    async startDay() {
      const { me, settings } = get();
      if (!me || todayAttendance(get())) return;
      // Punch-in needs location "all the time" (to record the route and count kilometres)
      // and a GPS fix (where the day started).
      if (!(await ensureLocationPermission(true))) {
        Alert.alert('Cannot punch in', 'Allow location "all the time" for Only Truth Field, then punch in again. It is needed to record your route and kilometres.');
        return;
      }
      const pos = await currentPosition();
      if (!pos) {
        Alert.alert('No GPS fix', 'Could not get your location. Turn on location, step outside or near a window, and punch in again.');
        return;
      }
      const row: Attendance = {
        rep_id: me.id,
        work_date: istDate(),
        started_at: new Date().toISOString(),
        ended_at: null,
        start_lat: Number(pos.coords.latitude.toFixed(6)),
        start_lng: Number(pos.coords.longitude.toFixed(6)),
        end_lat: null,
        end_lng: null,
      };
      set({ attendance: row });
      await bufferPings([toPing(pos, 'start')]);
      enqueue({ kind: 'attendance', row });
      try {
        await startTracking(settings.ping_interval_s);
      } catch (e) {
        Alert.alert('Could not start route tracking', e instanceof Error ? e.message : String(e));
      }
    },

    async endDay() {
      const att = todayAttendance(get());
      if (!att || att.ended_at) return;
      if (activeVisit(get())) {
        Alert.alert('Check out first', 'Finish the visit you are checked in at before punching out.');
        return;
      }
      const sure = await new Promise<boolean>((resolve) =>
        Alert.alert('Punch out?', 'This ends your day and stops recording your route. You cannot punch in again today.', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Punch out', style: 'destructive', onPress: () => resolve(true) },
        ]),
      );
      if (!sure) return;
      const pos = await currentPosition().catch(() => null);
      const row: Attendance = {
        ...att,
        ended_at: new Date().toISOString(),
        km: null,
        end_lat: pos ? Number(pos.coords.latitude.toFixed(6)) : null,
        end_lng: pos ? Number(pos.coords.longitude.toFixed(6)) : null,
      };
      set({ attendance: row });
      if (pos) await bufferPings([toPing(pos, 'end')]);
      enqueue({ kind: 'attendance', row });
      await stopTracking().catch(() => {});
    },

    async checkIn(retailerId) {
      const s = get();
      const att = todayAttendance(s);
      const r = s.retailers.find((x) => x.id === retailerId);
      if (!s.me || !r || !att || att.ended_at || activeVisit(s)) return null;
      if (!(await ensureLocationPermission(false))) return null;
      const pos = await currentPosition();
      if (!pos) {
        Alert.alert('No GPS fix', 'Could not get your location. Step outside or near a window and try again.');
        return null;
      }
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      // an outlet with no saved location (imported from a list) gets this check-in as its location
      const pinned = r.lat == null || r.lng == null;
      const d = pinned ? 0 : Math.round(haversineM(lat, lng, r.lat!, r.lng!));
      const v: Visit = {
        id: randomUUID(),
        rep_id: s.me.id,
        retailer_id: r.id,
        work_date: istDate(),
        checkin_at: new Date().toISOString(),
        checkout_at: null,
        lat,
        lng,
        accuracy: pos.coords.accuracy ?? null,
        mocked: Boolean(pos.mocked),
        distance_m: d,
        outside_geofence: d > s.settings.geofence_m,
        photo_path: null,
        outcome: null,
        no_order_reason: null,
        order_id: null,
      };
      await bufferPings([toPing(pos, 'checkin')]);
      if (pinned) set({ retailers: get().retailers.map((x) => (x.id === r.id ? { ...x, lat, lng } : x)) });
      saveVisit(v);
      return v;
    },

    async attachPhoto(visitId, uri) {
      const s = get();
      const v = s.visits.find((x) => x.id === visitId);
      if (!s.me || !v) return;
      const local = await savePhoto(uri, `visit-${visitId}.jpg`);
      const path = `${s.me.id}/visits/${visitId}.jpg`;
      enqueue({ kind: 'photo', localUri: local, path });
      saveVisit({ ...v, photo_path: path });
    },

    placeOrder(retailerId, cart, note) {
      const s = get();
      const v = activeVisit(s);
      if (!s.me || !v || v.retailer_id !== retailerId) return null;
      const items: OrderLine[] = Object.entries(cart)
        .filter(([, q]) => q > 0)
        .map(([id, qty]) => {
          const p = s.products.find((x) => x.id === id);
          return p ? { product_id: p.id, product_name: p.name, qty, ptr: p.ptr, gst_rate: p.gst_rate } : null;
        })
        .filter((x): x is OrderLine => x !== null);
      if (!items.length) return null;
      const t = orderTotals(items);
      const now = new Date().toISOString();
      const o: Order = {
        id: randomUUID(),
        order_no: null,
        retailer_id: retailerId,
        order_date: istDate(),
        placed_at: now,
        status: 'placed',
        ...t,
        note: note.trim() || null,
        items,
        _local: true,
      };
      set({ orders: [o, ...s.orders] });
      enqueue({
        kind: 'order',
        payload: { id: o.id, retailer_id: retailerId, visit_id: v.id, order_date: o.order_date, placed_at: now, note: o.note, items: items.map((i) => ({ product_id: i.product_id, qty: i.qty })) },
      });
      checkout({ outcome: 'order', order_id: o.id, no_order_reason: null });
      return o;
    },

    noOrder(reason) {
      checkout({ outcome: 'no_order', no_order_reason: reason, order_id: null });
    },

    addRetailer(f, photoUri) {
      const s = get();
      if (!s.me) return null;
      const id = randomUUID();
      let photo_path: string | null = null;
      if (photoUri) {
        photo_path = `${s.me.id}/outlets/${id}.jpg`;
        const path = photo_path;
        savePhoto(photoUri, `outlet-${id}.jpg`)
          .then((local) => enqueue({ kind: 'photo', localUri: local, path }))
          .catch(() => {});
      }
      const row: Retailer = {
        id,
        name: f.name.trim(),
        owner_name: f.owner_name.trim(),
        phone: f.phone.trim(),
        outlet_type: f.outlet_type,
        beat_id: f.beat_id,
        address: f.address.trim(),
        pincode: f.pincode.trim(),
        gstin: f.gstin.trim().toUpperCase() || null,
        lat: f.lat,
        lng: f.lng,
        status: 'pending',
        photo_path,
        created_by: s.me.id,
        created_at: new Date().toISOString(),
      };
      set({ retailers: [...s.retailers, { ...row, _local: true }] });
      enqueue({ kind: 'retailer', row });
      return row;
    },

    dismissFailed(qid) {
      set((s) => ({ failed: s.failed.filter((x) => x.qid !== qid) }));
    },
  };
});

// Save to the phone shortly after every change.
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useApp.subscribe((s) => {
  if (!s.hydrated) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data: Partial<Data> = {};
    for (const k of DATA_KEYS) (data as Record<string, unknown>)[k] = s[k];
    AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
  }, 400);
});
