// Date helpers. Business dates are calendar dates (no time zone) stored as
// "YYYY-MM-DD" strings, which sort and compare correctly as plain strings.
// "Today" is evaluated in Philippine time (Asia/Manila).

export type ISODate = string; // YYYY-MM-DD

export const TZ = "Asia/Manila";

export function todayISO(now: Date = new Date()): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const toUTC = (s: ISODate) => new Date(s + "T00:00:00Z");
const fromUTC = (d: Date): ISODate => d.toISOString().slice(0, 10);

export function addDays(s: ISODate, n: number): ISODate {
  const d = toUTC(s); d.setUTCDate(d.getUTCDate() + n); return fromUTC(d);
}
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(a).getTime() - toUTC(b).getTime()) / 86400000);
}
export function startOfMonth(s: ISODate): ISODate { return s.slice(0, 8) + "01"; }
export function endOfMonth(s: ISODate): ISODate {
  const d = toUTC(startOfMonth(s)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return fromUTC(d);
}
export function addMonths(s: ISODate, n: number): ISODate {
  const d = toUTC(startOfMonth(s)); d.setUTCMonth(d.getUTCMonth() + n); return fromUTC(d);
}
export function monthKey(s: ISODate): string { return s.slice(0, 7); } // YYYY-MM
export function quarterOf(s: ISODate): number { return Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1; }

/** Every month key from a to b inclusive. */
export function monthsBetween(a: ISODate, b: ISODate): string[] {
  const out: string[] = [];
  let cur = startOfMonth(a);
  while (cur <= b) { out.push(monthKey(cur)); cur = addMonths(cur, 1); }
  return out;
}

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

export function formatDate(s: ISODate | null | undefined): string {
  if (!s) return "—";
  const [y, m, d] = s.split("-");
  return `${MONTH_SHORT[Number(m) - 1]} ${Number(d)}, ${y}`;
}
export function formatMonth(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTH_SHORT[Number(m) - 1]} ${y}`;
}

export type RangePreset = "today" | "week" | "month" | "quarter" | "ytd" | "all" | "custom";
export const RANGE_LABELS: Record<RangePreset, string> = {
  today: "Today", week: "This Week", month: "This Month", quarter: "This Quarter", ytd: "Year to Date", all: "All Time", custom: "Custom Range",
};

export interface DateRange { from: ISODate; to: ISODate; preset: RangePreset; label: string }

/** Resolve a dashboard date filter. Weeks start on Monday. */
export function resolveRange(preset: string | undefined, from?: string, to?: string, today: ISODate = todayISO()): DateRange {
  const p = (preset && preset in RANGE_LABELS ? preset : "ytd") as RangePreset;
  let f: ISODate, t: ISODate = today;
  switch (p) {
    case "today": f = today; break;
    case "week": { const dow = (toUTC(today).getUTCDay() + 6) % 7; f = addDays(today, -dow); t = addDays(f, 6); break; }
    case "month": f = startOfMonth(today); t = endOfMonth(today); break;
    case "quarter": { const q = quarterOf(today); f = `${today.slice(0, 4)}-${String((q - 1) * 3 + 1).padStart(2, "0")}-01`; t = endOfMonth(addMonths(f, 2)); break; }
    case "all": f = "2000-01-01"; t = "2099-12-31"; break;
    case "custom":
      f = isISODate(from) ? from : `${today.slice(0, 4)}-01-01`;
      t = isISODate(to) ? to : today;
      if (f > t) [f, t] = [t, f];
      break;
    default: f = `${today.slice(0, 4)}-01-01`; t = today;
  }
  const label = p === "custom" ? `${formatDate(f)} – ${formatDate(t)}` : RANGE_LABELS[p];
  return { from: f, to: t, preset: p, label };
}

/** Convert an Excel/JS Date (local midnight or UTC midnight) to an ISO date safely. */
export function dateToISO(d: Date): ISODate {
  // exceljs returns dates as UTC midnight; guard against local-time offsets
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (d.getUTCHours() >= 12) utc.setUTCDate(utc.getUTCDate() + 1);
  return fromUTC(utc);
}
