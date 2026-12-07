import { describe, it, expect } from "vitest";
import { toCents, centsToDb, parseMoneyInput, peso } from "@/lib/money";
import { resolveRange, monthsBetween, endOfMonth, addDays } from "@/lib/dates";
import {
  bankRunningBalances, bankBalanceAsOf, budgetLedger, budgetTotals, collectionStatus, collectionBalance,
  parseBillingPeriod, vatStatus, vatDueDate, vatAlert, odometerAnalysis, mileageSummary, unusualThresholds, monthlyCashFlow,
} from "@/lib/finance";

describe("money", () => {
  it("parses NUMERIC strings exactly", () => {
    expect(toCents("709705.46")).toBe(70970546);
    expect(toCents("-4.52")).toBe(-452);
    expect(toCents("0.10") + toCents("0.20")).toBe(30);
    expect(centsToDb(70970546)).toBe("709705.46");
    expect(centsToDb(-452)).toBe("-4.52");
  });
  it("validates user money input", () => {
    expect(parseMoneyInput("₱12,500.75")).toBe(1250075);
    expect(parseMoneyInput("12.345")).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
    expect(peso(1250075)).toContain("12,500.75");
  });
});

describe("dates", () => {
  const today = "2026-12-07"; // a Monday
  it("resolves dashboard presets", () => {
    expect(resolveRange("today", undefined, undefined, today)).toMatchObject({ from: today, to: today });
    expect(resolveRange("week", undefined, undefined, today)).toMatchObject({ from: "2026-12-07", to: "2026-12-13" });
    expect(resolveRange("month", undefined, undefined, today)).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(resolveRange("quarter", undefined, undefined, today)).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(resolveRange("ytd", undefined, undefined, today)).toMatchObject({ from: "2026-01-01", to: today });
    expect(resolveRange("custom", "2026-03-31", "2026-02-01", today)).toMatchObject({ from: "2026-02-01", to: "2026-03-31" });
  });
  it("handles month math", () => {
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(monthsBetween("2026-11-15", "2027-02-01")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

// Bank Cash Flow sheet, Jul 18 – Aug 17 2026 (rows 2–13 of the workbook).
const bankRows = [
  { id: "3", date: "2026-07-24", sequence: 1, cashOut: 8000000, cashIn: 0, affectsBalance: false },
  { id: "4", date: "2026-07-24", sequence: 2, cashOut: 10000000, cashIn: 0, affectsBalance: false },
  { id: "5", date: "2026-07-24", sequence: 3, cashOut: 0, cashIn: 8699477, affectsBalance: true },
  { id: "6", date: "2026-07-27", sequence: 1, cashOut: 6705121, cashIn: 0, affectsBalance: true },
  { id: "8", date: "2026-07-30", sequence: 1, cashOut: 0, cashIn: 10608000, affectsBalance: true },
  { id: "9", date: "2026-07-30", sequence: 2, cashOut: 16000000, cashIn: 0, affectsBalance: false },
  { id: "10", date: "2026-07-31", sequence: 1, cashOut: 3280000, cashIn: 0, affectsBalance: true },
  { id: "12", date: "2026-08-15", sequence: 1, cashOut: 8000000, cashIn: 0, affectsBalance: true },
  { id: "13", date: "2026-08-17", sequence: 1, cashOut: 1710800, cashIn: 0, affectsBalance: true },
];

describe("bank running balance", () => {
  it("reproduces the workbook's final balance of ₱705,821.02", () => {
    const out = bankRunningBalances(70970546, bankRows);
    expect(out[out.length - 1].balance).toBe(70582102);
  });
  it("excludes 'No' rows and recalculates after edits/deletes, in any input order", () => {
    const shuffled = [...bankRows].reverse();
    expect(bankRunningBalances(70970546, shuffled).at(-1)!.balance).toBe(70582102);
    const edited = bankRows.map((r) => (r.id === "6" ? { ...r, cashOut: 0 } : r));
    expect(bankRunningBalances(70970546, edited).at(-1)!.balance).toBe(70582102 + 6705121);
    const deleted = bankRows.filter((r) => r.id !== "13");
    expect(bankRunningBalances(70970546, deleted).at(-1)!.balance).toBe(70582102 + 1710800);
  });
  it("gives the balance as of a date", () => {
    expect(bankBalanceAsOf(70970546, bankRows, "2026-07-27")).toBe(70970546 + 8699477 - 6705121);
  });
});

describe("budget ledger", () => {
  const rows = [
    { id: "a", date: "2026-02-14", sequence: 1, type: "WEEKLY_EXPENSE" as const, amount: 13408441, statedBalance: 4178304 },
    { id: "b", date: "2026-02-21", sequence: 1, type: "WEEKLY_EXPENSE" as const, amount: 6447490, statedBalance: null },
    { id: "c", date: "2026-02-21", sequence: 2, type: "ALLOCATION" as const, amount: 15000000, statedBalance: 12730814 },
  ];
  it("computes cumulative allocated, expenses, remaining and variance", () => {
    const out = budgetLedger(17586745, rows);
    expect(out[0]).toMatchObject({ cumulativeAllocated: 17586745, cumulativeExpenses: 13408441, remaining: 4178304, variance: 0 });
    expect(out[2]).toMatchObject({ cumulativeAllocated: 32586745, cumulativeExpenses: 19855931, remaining: 12730814, variance: 0 });
    const t = budgetTotals(17586745, rows);
    expect(t.remaining).toBe(12730814);
    expect(t.utilization).toBeCloseTo(19855931 / 32586745);
  });
  it("flags budget overruns", () => {
    expect(budgetTotals(100, [{ id: "x", date: "2026-01-01", sequence: 0, type: "WEEKLY_EXPENSE", amount: 150, statedBalance: null }]).overBudget).toBe(true);
  });
});

describe("collections", () => {
  const base = { billedAmount: 100000, grossAmount: 0, netAmount: 0, expectedCollectionDate: "2026-08-30", date: null };
  it("derives Pending / Partially Collected / Collected / Overdue", () => {
    expect(collectionStatus(base, "2026-08-01")).toBe("Pending");
    expect(collectionStatus(base, "2026-09-01")).toBe("Overdue");
    expect(collectionStatus({ ...base, grossAmount: 40000, netAmount: 39000 }, "2026-08-01")).toBe("Partially Collected");
    expect(collectionStatus({ ...base, grossAmount: 100000, netAmount: 98000 }, "2026-09-01")).toBe("Collected");
    expect(collectionStatus({ ...base, billedAmount: null, netAmount: 5, grossAmount: 5 }, "2026-09-01")).toBe("Collected");
  });
  it("computes collection balance = expected − collected", () => {
    expect(collectionBalance({ ...base, grossAmount: 40000, netAmount: 39000 })).toBe(60000);
    expect(collectionBalance({ ...base, billedAmount: null })).toBeNull();
  });
  it("parses billing periods and infers the year from the collection date", () => {
    expect(parseBillingPeriod("Oct 16 - 31", "2025-12-11", 2026)).toEqual({ start: "2025-10-16", end: "2025-10-31" });
    expect(parseBillingPeriod("Dec 16 - 31", "2026-02-05", 2026)).toEqual({ start: "2025-12-16", end: "2025-12-31" });
    expect(parseBillingPeriod("Feb 16 - 28", "2026-04-14", 2026)).toEqual({ start: "2026-02-16", end: "2026-02-28" });
    expect(parseBillingPeriod("Aug 16 - 30", null, 2026)).toEqual({ start: "2026-08-16", end: "2026-08-30" });
    expect(parseBillingPeriod("Dec 28 – Jan 3", null, 2025)).toEqual({ start: "2025-12-28", end: "2026-01-03" });
    expect(parseBillingPeriod("(unspecified – possible duplicate)", null, 2026)).toBeNull();
  });
});

describe("VAT", () => {
  it("mirrors the workbook status formula", () => {
    expect(vatStatus(null, null)).toBe("Pending Filing");
    expect(vatStatus(14562024, null)).toBe("Awaiting Payment");
    expect(vatStatus(100, 100)).toBe("Paid - Reconciled");
    expect(vatStatus(100, 90)).toBe("Paid - Variance");
  });
  it("computes BIR due dates and reminders", () => {
    expect(vatDueDate(2026, 1)).toBe("2026-04-25");
    expect(vatDueDate(2026, 4)).toBe("2027-01-25");
    expect(vatAlert("Pending Filing", "2027-01-25", "2027-01-10", 30)).toBe("due-soon");
    expect(vatAlert("Awaiting Payment", "2026-10-25", "2026-12-07", 30)).toBe("overdue");
    expect(vatAlert("Paid - Reconciled", "2026-10-25", "2026-12-07", 30)).toBeNull();
  });
});

describe("odometer", () => {
  it("matches the workbook's data checks", () => {
    const rows = [
      { id: "1", date: "2026-08-06", reading: 32595 },
      { id: "2", date: "2026-08-11", reading: 32977 },
      { id: "3", date: "2026-08-14", reading: 33336 },
      { id: "4", date: "2026-08-20", reading: 33000 },
      { id: "5", date: "2026-08-25", reading: 40000 },
      { id: "6", date: "2026-08-26", reading: null },
    ];
    const out = odometerAnalysis(rows, 3000);
    expect(out.map((r) => r.status)).toEqual([
      "OK - first reading", "OK", "OK", "CHECK: negative - verify entry", "CHECK: unusually large jump", "MISSING: no reading captured",
    ]);
    expect(out[1].kmSincePrevious).toBe(382);
    expect(out[4].kmSincePrevious).toBe(40000 - 33336);
    const s = mileageSummary(out);
    expect(s).toMatchObject({ readings: 5, latestReading: 40000, flagged: 2, missing: 1, totalKm: 741 });
  });
});

describe("unusual expenses & cash flow", () => {
  it("sets a per-category threshold at multiplier × median", () => {
    const rows = [1, 2, 3, 4, 5].map((n) => ({ categoryId: "fuel", amount: n * 1000 }));
    expect(unusualThresholds(rows, 2).get("fuel")).toBe(6000);
    expect(unusualThresholds(rows.slice(0, 3), 2).has("fuel")).toBe(false);
  });
  it("computes net and running cash flow", () => {
    const out = monthlyCashFlow(["2026-01", "2026-02"], new Map([["2026-01", 500], ["2026-02", 100]]), new Map([["2026-01", 300], ["2026-02", 250]]));
    expect(out).toEqual([
      { month: "2026-01", cashIn: 500, cashOut: 300, net: 200, running: 200 },
      { month: "2026-02", cashIn: 100, cashOut: 250, net: -150, running: 50 },
    ]);
  });
});
