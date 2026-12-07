// Core financial calculation rules (pure functions, no database access).
// Every figure the app shows is produced by one of these functions from the
// underlying records, so the rules live in exactly one place and are unit-tested.
// All amounts are integer centavos (see money.ts).

import type { Cents } from "./money";
import { addDays, diffDays, type ISODate } from "./dates";

// ---------------------------------------------------------------------------
// Bank running balance
// Running Balance = Previous Balance + Actual Bank Credits − Actual Bank Debits
// Rows with affectsBalance = false ("No") are excluded from the calculation.
// ---------------------------------------------------------------------------
export interface BankRow { id: string; date: ISODate; sequence: number; createdAt?: string | Date; cashIn: Cents; cashOut: Cents; affectsBalance: boolean }

export function sortBankRows<T extends BankRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1
      : a.sequence !== b.sequence ? a.sequence - b.sequence
      : String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || a.id.localeCompare(b.id));
}

export function bankRunningBalances<T extends BankRow>(opening: Cents, rows: T[]): (T & { balance: Cents; effect: Cents })[] {
  let bal = opening;
  return sortBankRows(rows).map((r) => {
    const effect = r.affectsBalance ? r.cashIn - r.cashOut : 0;
    bal += effect;
    return { ...r, effect, balance: bal };
  });
}

/** Balance as of the end of a given date. */
export function bankBalanceAsOf(opening: Cents, rows: BankRow[], asOf: ISODate): Cents {
  return rows.reduce((b, r) => (r.date <= asOf && r.affectsBalance ? b + r.cashIn - r.cashOut : b), opening);
}

// ---------------------------------------------------------------------------
// Budget ledger
// Cumulative Budget Allocated = Beginning Balance + All Budget Allocations (+ adjustments)
// Cumulative Expenses        = Total recorded (weekly) expenses
// Remaining Budget           = Cumulative Budget Allocated − Cumulative Expenses
// Variance (when a source balance was stated) = Stated − Calculated
// ---------------------------------------------------------------------------
export type BudgetType = "ALLOCATION" | "WEEKLY_EXPENSE" | "ADJUSTMENT";
export interface BudgetRow { id: string; date: ISODate; sequence: number; type: BudgetType; amount: Cents; statedBalance: Cents | null; createdAt?: string | Date }

export function budgetLedger<T extends BudgetRow>(beginning: Cents, rows: T[]) {
  let alloc = beginning, exp = 0;
  const sorted = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.sequence - b.sequence || String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))));
  return sorted.map((r) => {
    if (r.type === "WEEKLY_EXPENSE") exp += r.amount; else alloc += r.amount;
    const remaining = alloc - exp;
    const variance = r.statedBalance === null ? null : r.statedBalance - remaining;
    return { ...r, cumulativeAllocated: alloc, cumulativeExpenses: exp, remaining, variance, varianceFlag: variance !== null && Math.abs(variance) > 1 };
  });
}

export function budgetTotals(beginning: Cents, rows: BudgetRow[]) {
  const allocations = rows.filter((r) => r.type !== "WEEKLY_EXPENSE").reduce((a, r) => a + r.amount, 0);
  const expenses = rows.filter((r) => r.type === "WEEKLY_EXPENSE").reduce((a, r) => a + r.amount, 0);
  const allocated = beginning + allocations;
  const remaining = allocated - expenses;
  const utilization = allocated > 0 ? expenses / allocated : 0;
  return { beginning, allocations, allocated, expenses, remaining, utilization, overBudget: remaining < 0 };
}

// ---------------------------------------------------------------------------
// Collections
// Collection Balance = Expected Billing Amount − Actual Collections
// A collection never moves the bank balance by itself — only the bank deposit does.
// ---------------------------------------------------------------------------
export type CollectionStatus = "Pending" | "Partially Collected" | "Collected" | "Overdue";

export interface CollectionInput { billedAmount: Cents | null; grossAmount: Cents; netAmount: Cents; expectedCollectionDate: ISODate | null; date: ISODate | null }

/** What has been settled against the billing: amount received plus tax withheld. */
export const collectedAmount = (c: { grossAmount: Cents; netAmount: Cents }) => Math.max(c.grossAmount, c.netAmount);

export function collectionBalance(c: CollectionInput): Cents | null {
  if (c.billedAmount === null) return null;
  return Math.max(0, c.billedAmount - collectedAmount(c));
}

export function collectionStatus(c: CollectionInput, today: ISODate): CollectionStatus {
  const got = collectedAmount(c);
  const billed = c.billedAmount;
  if (got > 0 && (billed === null || got >= billed)) return "Collected";
  const late = c.expectedCollectionDate !== null && today > c.expectedCollectionDate;
  if (got > 0) return late ? "Overdue" : "Partially Collected";
  return late ? "Overdue" : "Pending";
}

export function defaultExpectedCollectionDate(periodEnd: ISODate | null, termDays: number): ISODate | null {
  return periodEnd ? addDays(periodEnd, termDays) : null;
}

/** Parse a billing period like "Oct 16 - 31", "Feb 16 - 28", "Jul 1 - 15", "Dec 28 – Jan 3". */
export function parseBillingPeriod(text: string, refDate: ISODate | null, fallbackYear: number): { start: ISODate; end: ISODate } | null {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const m = text.trim().toLowerCase().match(/^([a-z]{3})[a-z.]*\s*(\d{1,2})\s*[-–—to]+\s*(?:([a-z]{3})[a-z.]*\s*)?(\d{1,2})$/);
  if (!m) return null;
  const m1 = months.indexOf(m[1]); const m2 = m[3] ? months.indexOf(m[3]) : m1;
  if (m1 < 0 || m2 < 0) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const build = (y: number) => {
    const y2 = m2 < m1 ? y + 1 : y;
    const lastDay = new Date(Date.UTC(y2, m2 + 1, 0)).getUTCDate();
    return { start: `${y}-${pad(m1 + 1)}-${pad(Number(m[2]))}`, end: `${y2}-${pad(m2 + 1)}-${pad(Math.min(Number(m[4]), lastDay))}` };
  };
  if (refDate) {
    // A billing period is collected after it starts: pick the latest year where start <= collection date.
    const y = Number(refDate.slice(0, 4));
    const cur = build(y);
    return cur.start <= refDate ? cur : build(y - 1);
  }
  return build(fallbackYear);
}

// ---------------------------------------------------------------------------
// VAT tracker  (mirrors the workbook's status formula)
// ---------------------------------------------------------------------------
export type VatStatus = "Pending Filing" | "Awaiting Payment" | "Paid - Reconciled" | "Paid - Variance";
export function vatStatus(payable: Cents | null, remitted: Cents | null): VatStatus {
  if (payable === null) return "Pending Filing";
  if (!remitted) return "Awaiting Payment";
  return payable - remitted === 0 ? "Paid - Reconciled" : "Paid - Variance";
}
export const vatVariance = (payable: Cents | null, remitted: Cents | null): Cents | null => (payable === null ? null : payable - (remitted ?? 0));

/** Standard BIR 2550Q deadline: 25 days after the close of the quarter. */
export function vatDueDate(year: number, quarter: number): ISODate {
  const endMonth = quarter * 3; // 3,6,9,12
  const end = new Date(Date.UTC(year, endMonth, 0)).toISOString().slice(0, 10);
  return addDays(end, 25);
}

export type VatAlert = "overdue" | "due-soon" | null;
export function vatAlert(status: VatStatus, dueDate: ISODate, today: ISODate, reminderDays: number): VatAlert {
  if (status === "Paid - Reconciled") return null;
  const d = diffDays(dueDate, today);
  if (d < 0) return "overdue";
  if (d <= reminderDays) return "due-soon";
  return null;
}

// ---------------------------------------------------------------------------
// Odometer  (mirrors the workbook: difference vs the highest earlier-dated reading)
// ---------------------------------------------------------------------------
export type OdoStatus = "OK - first reading" | "OK" | "CHECK: negative - verify entry" | "CHECK: unusually large jump" | "MISSING: no reading captured";
export interface OdoRow { id: string; date: ISODate; reading: number | null; createdAt?: string | Date }

export function odometerAnalysis<T extends OdoRow>(rows: T[], largeJumpKm: number) {
  const sorted = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))));
  return sorted.map((r) => {
    if (r.reading === null) return { ...r, kmSincePrevious: null as number | null, status: "MISSING: no reading captured" as OdoStatus };
    const earlier = sorted.filter((p) => p.date < r.date && p.reading !== null).map((p) => p.reading as number);
    if (earlier.length === 0) return { ...r, kmSincePrevious: null, status: "OK - first reading" as OdoStatus };
    const km = r.reading - Math.max(...earlier);
    const status: OdoStatus = km < 0 ? "CHECK: negative - verify entry" : km > largeJumpKm ? "CHECK: unusually large jump" : "OK";
    return { ...r, kmSincePrevious: km, status };
  });
}

export function mileageSummary(analysed: { date: ISODate; reading: number | null; kmSincePrevious: number | null; status: OdoStatus }[]) {
  const valid = analysed.filter((r) => r.reading !== null);
  const first = valid[0], last = valid[valid.length - 1];
  const okKm = analysed.filter((r) => r.status === "OK").reduce((a, r) => a + (r.kmSincePrevious ?? 0), 0);
  const days = first && last ? Math.max(1, diffDays(last.date, first.date)) : 0;
  return {
    readings: valid.length,
    firstReading: first?.reading ?? null, firstDate: first?.date ?? null,
    latestReading: last?.reading ?? null, latestDate: last?.date ?? null,
    totalKm: okKm,
    avgKmPerDay: days ? Math.round(okKm / days) : 0,
    flagged: analysed.filter((r) => r.status.startsWith("CHECK")).length,
    missing: analysed.filter((r) => r.status.startsWith("MISSING")).length,
  };
}

// ---------------------------------------------------------------------------
// Unusually high expenses: amount > multiplier × median of the same category
// (needs at least `minSamples` records in that category to be meaningful).
// ---------------------------------------------------------------------------
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function unusualThresholds(rows: { categoryId: string; amount: Cents }[], multiplier: number, minSamples = 5): Map<string, Cents> {
  const by = new Map<string, number[]>();
  for (const r of rows) by.set(r.categoryId, [...(by.get(r.categoryId) ?? []), r.amount]);
  const out = new Map<string, Cents>();
  for (const [k, v] of by) if (v.length >= minSamples) out.set(k, Math.round(median(v) * multiplier));
  return out;
}

// ---------------------------------------------------------------------------
// Monthly cash flow (company-wide P&L-style view, separate from the bank ledger)
// Net Cash Flow = Total Cash In − Total Cash Out; Running = cumulative net.
// ---------------------------------------------------------------------------
export function monthlyCashFlow(months: string[], collections: Map<string, Cents>, expenses: Map<string, Cents>) {
  let running = 0;
  return months.map((m) => {
    const cashIn = collections.get(m) ?? 0, cashOut = expenses.get(m) ?? 0, net = cashIn - cashOut;
    running += net;
    return { month: m, cashIn, cashOut, net, running };
  });
}
