// Vehicles module: distance, fuel used and fuel efficiency per truck, from the odometer log
// and Fuel expenses. Pure functions (no database) so they are easy to test.
import { odometerAnalysis, type OdoRow, type OdoStatus } from "./finance";
import type { Cents } from "./money";

export interface ReadingIn extends OdoRow { source: string; importRef: string | null; notes: string | null }
export interface FuelIn { id: string; date: string; description: string; amount: Cents; liters: number | null; odometer: number | null }

export interface LogRow {
  id: string; date: string; reading: number | null; km: number | null; status: OdoStatus;
  /** The Fuel expense this reading came from (entered on the expense form) */
  expense: { id: string; description: string; amount: Cents; liters: number | null } | null;
  kmPerLiter: number | null; source: string; notes: string | null;
}

/** The odometer log of one truck, each reading joined to the fuel-up it was entered with. km/L = km since the previous reading ÷ liters of that fill-up. */
export function buildLog(readings: ReadingIn[], fuel: FuelIn[], largeJumpKm: number): LogRow[] {
  const byId = new Map(fuel.map((f) => [f.id, f]));
  return odometerAnalysis(readings, largeJumpKm).map((r) => {
    const f = r.importRef?.startsWith("exp:") ? byId.get(r.importRef.slice(4)) ?? null : null;
    const km = r.kmSincePrevious;
    const kmPerLiter = f && f.liters && f.liters > 0 && r.status === "OK" && km !== null && km > 0 ? km / f.liters : null;
    return {
      id: r.id, date: r.date, reading: r.reading, km, status: r.status, kmPerLiter, source: r.source, notes: r.notes,
      expense: f ? { id: f.id, description: f.description, amount: f.amount, liters: f.liters } : null,
    };
  });
}

export interface PeriodStats {
  distanceKm: number; liters: number; fuelCost: Cents; fuelUps: number;
  /** km/L over fill-ups that have both a valid distance and liters */
  kmPerLiter: number | null;
  /** Fuel cost per km travelled */
  costPerKm: number | null;
  /** km and liters behind kmPerLiter (to combine trucks into a fleet figure) */
  effKm: number; effLiters: number;
}

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export function periodStats(log: LogRow[], fuel: FuelIn[], from: string, to: string): PeriodStats {
  const rows = log.filter((r) => inRange(r.date, from, to));
  const distanceKm = rows.filter((r) => r.status === "OK").reduce((a, r) => a + (r.km ?? 0), 0);
  const f = fuel.filter((x) => inRange(x.date, from, to));
  const liters = f.reduce((a, x) => a + (x.liters ?? 0), 0);
  const fuelCost = f.reduce((a, x) => a + x.amount, 0) as Cents;
  const eff = rows.filter((r) => r.kmPerLiter !== null);
  const effKm = eff.reduce((a, r) => a + (r.km ?? 0), 0), effL = eff.reduce((a, r) => a + (r.expense?.liters ?? 0), 0);
  return {
    distanceKm, liters: Math.round(liters * 100) / 100, fuelCost, fuelUps: f.length,
    kmPerLiter: effL > 0 ? effKm / effL : null,
    costPerKm: distanceKm > 0 ? fuelCost / 100 / distanceKm : null,
    effKm, effLiters: effL,
  };
}

/** Change of km/L against the 3 months before `from`; a drop of `dropPct` % or more is flagged. */
export function efficiencyTrend(log: LogRow[], fuel: FuelIn[], from: string, to: string, dropPct: number) {
  const now = periodStats(log, fuel, from, to).kmPerLiter;
  const base = periodStats(log, fuel, shiftMonths(from, -3), addDays(from, -1)).kmPerLiter;
  const changePct = now !== null && base !== null && base > 0 ? ((now - base) / base) * 100 : null;
  return { baseline: base, changePct, flagged: changePct !== null && changePct <= -dropPct };
}

/** km/L for each of the `n` calendar months ending with the month of `to`. */
export function monthlyEfficiency(log: LogRow[], fuel: FuelIn[], to: string, n = 6) {
  const out: { month: string; kmPerLiter: number | null; distanceKm: number; liters: number }[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const start = shiftMonths(`${to.slice(0, 7)}-01`, -k);
    const end = addDays(shiftMonths(start, 1), -1);
    const s = periodStats(log, fuel, start, end);
    out.push({ month: start.slice(0, 7), kmPerLiter: s.kmPerLiter, distanceKm: s.distanceKm, liters: s.liters });
  }
  return out;
}

export function latestReading(log: LogRow[]) {
  const withReading = log.filter((r) => r.reading !== null);
  return withReading.length ? withReading[withReading.length - 1] : null;
}

// ---- small date helpers on ISO yyyy-mm-dd strings (UTC, no time zone surprises)
const toUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, d: number) => fromUTC(toUTC(iso) + d * 86_400_000);
export function shiftMonths(iso: string, m: number) {
  const y = +iso.slice(0, 4), mo = +iso.slice(5, 7) - 1 + m, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return fromUTC(Date.UTC(y, mo, Math.min(d, last)));
}
