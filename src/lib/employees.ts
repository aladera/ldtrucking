// Employee record helpers that need no database: document expiry checks,
// age and length of service. Used by the Employees pages, Dashboard alerts and tests.

export const EXPIRY_WARNING_DAYS = 30;

export type ExpiryState = "expired" | "soon" | "ok";

export const EXPIRY_DOCS = [
  { key: "licenseExpiry", label: "Driver's license" },
  { key: "nbiExpiry", label: "NBI clearance" },
  { key: "drugTestExpiry", label: "Drug test" },
  { key: "medicalExpiry", label: "Medical certificate" },
] as const;
export type ExpiryKey = (typeof EXPIRY_DOCS)[number]["key"];

const DAY = 86_400_000;
const toUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Whole days from `today` to `date` (negative = already past). */
export function daysUntil(date: string, today: string): number {
  return Math.round((toUTC(date) - toUTC(today)) / DAY);
}

export function expiryState(date: string | null | undefined, today: string, warnDays = EXPIRY_WARNING_DAYS): ExpiryState | null {
  if (!date) return null;
  const d = daysUntil(date, today);
  return d < 0 ? "expired" : d <= warnDays ? "soon" : "ok";
}

export interface ExpiryItem { key: ExpiryKey; label: string; date: string; state: ExpiryState; days: number }

/** Every dated document of one employee with its state, most urgent first. */
export function employeeExpiries(e: Partial<Record<ExpiryKey, string | null>>, today: string): ExpiryItem[] {
  const out: ExpiryItem[] = [];
  for (const d of EXPIRY_DOCS) {
    const date = e[d.key];
    const state = expiryState(date, today);
    if (date && state) out.push({ key: d.key, label: d.label, date, state, days: daysUntil(date, today) });
  }
  return out.sort((a, b) => a.days - b.days);
}

/** Documents that need action (expired or expiring within the warning window) across active employees. */
export function expiryAlerts<T extends Partial<Record<ExpiryKey, string | null>> & { id: string; name: string; active: boolean }>(emps: T[], today: string) {
  const out: (ExpiryItem & { employeeId: string; name: string })[] = [];
  for (const e of emps) {
    if (!e.active) continue;
    for (const x of employeeExpiries(e, today)) if (x.state !== "ok") out.push({ ...x, employeeId: e.id, name: e.name });
  }
  return out.sort((a, b) => a.days - b.days);
}

/** Completed years between two ISO dates (age, years of service). */
export function yearsBetween(from: string, to: string): number {
  let y = +to.slice(0, 4) - +from.slice(0, 4);
  if (to.slice(5) < from.slice(5)) y -= 1;
  return Math.max(0, y);
}

/** "2 yrs 3 mos" style length of service. */
export function serviceLength(hireDate: string | null | undefined, until: string): string | null {
  if (!hireDate || hireDate > until) return null;
  let months = (+until.slice(0, 4) - +hireDate.slice(0, 4)) * 12 + (+until.slice(5, 7) - +hireDate.slice(5, 7));
  if (+until.slice(8, 10) < +hireDate.slice(8, 10)) months -= 1;
  const y = Math.floor(months / 12), m = months % 12;
  if (y === 0 && m === 0) return "< 1 mo";
  return [y ? `${y} yr${y > 1 ? "s" : ""}` : "", m ? `${m} mo${m > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
}

/** Government numbers still missing (needed for remittances). */
export function missingGovIds(e: { sssNo?: string | null; philhealthNo?: string | null; pagibigNo?: string | null; tin?: string | null }): string[] {
  return ([["SSS", e.sssNo], ["PhilHealth", e.philhealthNo], ["Pag-IBIG", e.pagibigNo], ["TIN", e.tin]] as const).filter(([, v]) => !v).map(([l]) => l);
}

export const POSITIONS = ["Driver", "Helper", "Mechanic", "Dispatcher", "Office staff", "Other"];
export const EMPLOYMENT_TYPES = ["Regular", "Probationary", "Contractual / Project-based", "Part-time", "Reliever"];
export const CIVIL_STATUSES = ["Single", "Married", "Widowed", "Separated"];
export const LICENSE_TYPES = ["Professional", "Non-professional", "Student permit"];
