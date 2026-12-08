// Kilometres from a GPS trail. Same rules as public.day_km() in
// supabase/migrations/20261208000010_day_km.sql, so the timeline's legs add up to the saved
// total. If you change one, change the other.

export type Ping = { recorded_at: string; lat: number; lng: number; accuracy: number | null; mocked: boolean };

const MAX_ACCURACY = 100; // m: less accurate readings are ignored
const MIN_STEP = 30; // m: shorter steps are jitter
const MAX_SPEED = 41.7; // m/s (150 km/h): faster steps are glitches

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

/** The counted steps: each one is metres travelled, ending at time `at`. */
export function countedSteps(pings: Ping[]): { at: number; m: number }[] {
  const out: { at: number; m: number }[] = [];
  let last: { lat: number; lng: number; t: number } | null = null;
  let cand: { lat: number; lng: number; t: number } | null = null;
  for (const p of [...pings].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))) {
    if (p.mocked || (p.accuracy != null && p.accuracy > MAX_ACCURACY)) continue;
    const t = new Date(p.recorded_at).getTime() / 1000;
    if (!last) {
      last = { lat: p.lat, lng: p.lng, t };
      continue;
    }
    const d = haversineM(last.lat, last.lng, p.lat, p.lng);
    const dt = t - last.t;
    if (d < Math.max(MIN_STEP, p.accuracy ?? 0)) {
      cand = null;
      continue;
    }
    if (dt <= 0 || d / dt > MAX_SPEED) {
      if (cand) {
        const dt2 = t - cand.t;
        if (dt2 > 0 && haversineM(cand.lat, cand.lng, p.lat, p.lng) / dt2 <= MAX_SPEED) {
          last = { lat: p.lat, lng: p.lng, t };
          cand = null;
          continue;
        }
      }
      cand = { lat: p.lat, lng: p.lng, t };
      continue;
    }
    out.push({ at: t * 1000, m: d });
    last = { lat: p.lat, lng: p.lng, t };
    cand = null;
  }
  return out;
}

/** Kilometres between two moments (ms), from the counted steps of the whole day. */
export function kmBetween(steps: { at: number; m: number }[], from: number, to: number): number {
  let m = 0;
  for (const s of steps) if (s.at > from && s.at <= to) m += s.m;
  return m / 1000;
}

export const km1 = (km: number | null | undefined) => (km == null ? "—" : `${(Math.round(km * 10) / 10).toLocaleString("en-IN", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);
