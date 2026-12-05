import type { OrderLine } from './types';

/** Today's date in India as YYYY-MM-DD (the app's working day). */
export function istDate(d: Date = new Date()): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  return ist.toISOString().slice(0, 10);
}

/** Weekday in India, 0 = Sunday. */
export function istWeekday(d: Date = new Date()): number {
  return new Date(d.getTime() + 5.5 * 3600_000).getUTCDay();
}

export const inr = (n: number | null | undefined) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export function time(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600_000);
  let h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
export function orderTotals(lines: Pick<OrderLine, 'qty' | 'ptr' | 'gst_rate'>[]) {
  let sub = 0;
  let tax = 0;
  for (const l of lines) {
    const v = l.qty * l.ptr;
    sub += v;
    tax += (v * l.gst_rate) / 100;
  }
  return { subtotal: r2(sub), tax: r2(tax), total: r2(sub) + r2(tax) };
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const t = (x: number) => (x * Math.PI) / 180;
  const s = Math.sin(t(lat2 - lat1) / 2) ** 2 + Math.cos(t(lat1)) * Math.cos(t(lat2)) * Math.sin(t(lng2 - lng1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(s));
}
