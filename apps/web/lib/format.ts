/** Today's date in India as YYYY-MM-DD. */
export function istDate(d: Date = new Date()): string {
  return new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}
export function istWeekday(d: Date = new Date()): number {
  return new Date(d.getTime() + 5.5 * 3600_000).getUTCDay();
}
export function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const inr = (n: number | string | null | undefined) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");

const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const LONG = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

export const time = (iso: string | null | undefined) => (iso ? TIME.format(new Date(iso)) : "—");
export const day = (ymdOrIso: string) => DAY.format(new Date(ymdOrIso.length === 10 ? ymdOrIso + "T06:30:00Z" : ymdOrIso));
export const longDay = (ymd: string) => LONG.format(new Date(ymd + "T06:30:00Z"));

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const ORDER_STATUSES = ["placed", "accepted", "dispatched", "delivered", "rejected", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const STATUS_LABEL: Record<string, string> = {
  placed: "New",
  accepted: "Accepted",
  dispatched: "Dispatched",
  delivered: "Delivered",
  rejected: "Rejected",
  cancelled: "Cancelled",
  pending: "Awaiting approval",
  active: "Approved",
};

/** Current time in ms (kept out of components so render code stays pure). */
export const nowMs = () => Date.now();
