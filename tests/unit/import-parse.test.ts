// Parses the real workbook and checks the importer reproduces the workbook's own
// verified figures. The workbook holds company data, so it is not committed:
// put it at tests/fixtures/TruckingDashboard.xlsx (or set WORKBOOK_PATH) to run these.
import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { parseWorkbook, type ParsedWorkbook } from "@/lib/import/parse";
import { bankRunningBalances, budgetTotals } from "@/lib/finance";

const PATH = process.env.WORKBOOK_PATH ?? "tests/fixtures/TruckingDashboard.xlsx";
const CATS = ["Fuel", "Base Salary", "Overtime Pay", "Double Trip Pay", "Maintenance & Repairs", "Parking Fee", "Monthly Amortization", "Training Fee", "Legal Expenses", "Registration & Compliance", "Others / Miscellaneous"];

describe.skipIf(!existsSync(PATH))("Excel import parser (real workbook)", () => {
  let p: ParsedWorkbook;
  beforeAll(async () => { p = await parseWorkbook(readFileSync(PATH), { categories: CATS }); });

  it("reads every expense row and skips the TOTAL and instruction rows", () => {
    const ok = p.expenses.filter((e) => !e.errors.length);
    expect(ok.length).toBe(482);
    expect(p.expenses.every((e) => e.data.description !== "TOTAL")).toBe(true);
    const total = ok.reduce((a, e) => a + e.data.amount, 0);
    expect(total).toBe(287851072); // ₱2,878,510.72 — all rows
    const upTo413 = ok.filter((e) => e.row <= 413).reduce((a, e) => a + e.data.amount, 0);
    expect(upTo413).toBe(Math.round(p.workbookTotals.monthlySummaryTotal! * 100)); // matches the workbook's own summary
    expect(p.notes.some((n) => n.text.includes("only add up to row 413"))).toBe(true);
  });

  it("imports collections, excludes the flagged duplicate and keeps unbilled periods", () => {
    expect(p.collections.length).toBe(22);
    const dup = p.collections.find((c) => c.data.excluded)!;
    expect(dup.data.netAmount).toBe(23475187);
    const live = p.collections.filter((c) => !c.data.excluded);
    const collected = live.reduce((a, c) => a + c.data.netAmount, 0);
    expect(collected).toBe(Math.round(p.workbookTotals.collectionsTotal! * 100));
    const oct = p.collections.find((c) => c.data.billingPeriod === "Oct 16 - 31")!;
    expect(oct.data.periodStart).toBe("2025-10-16");
    expect(p.collections.filter((c) => c.data.netAmount === 0).length).toBe(4);
  });

  it("reproduces the bank running balance exactly (₱705,821.02) and links deposits to collections", () => {
    expect(p.bankOpening).toEqual({ date: "2026-07-18", balance: 70970546, ref: "Bank Cash Flow!2" });
    const ledger = bankRunningBalances(p.bankOpening!.balance, p.bank.map((b, i) => ({ id: String(i), ...b.data })));
    expect(ledger.at(-1)!.balance).toBe(70582102);
    expect(Math.round(p.workbookTotals.bankFinalBalance! * 100)).toBe(70582102);
    const linked = p.bank.filter((b) => b.data.cashInRef);
    expect(linked.map((b) => b.data.date)).toEqual(["2026-07-24", "2026-07-30"]);
  });

  it("reproduces the budget remaining balance (₱124,634.28)", () => {
    expect(p.budgetBeginning?.balance).toBe(17586745);
    const t = budgetTotals(p.budgetBeginning!.balance, p.budget.map((b, i) => ({ id: String(i), ...b.data })));
    expect(t.remaining).toBe(12463428);
    expect(t.remaining).toBe(Math.round(p.workbookTotals.budgetRemaining! * 100));
    expect(p.budget.find((b) => b.data.type === "ADJUSTMENT")?.data.amount).toBe(6789638);
  });

  it("reads VAT, accounting fees and odometer blocks", () => {
    expect(p.vat.map((v) => [v.data.year, v.data.quarter, v.data.payable])).toEqual([[2026, 1, 14562024], [2026, 2, 18335478], [2026, 3, null], [2026, 4, null]]);
    expect(p.fees.length).toBe(12);
    expect(p.fees.filter((f) => f.data.paid).reduce((a, f) => a + (f.data.feeAmount ?? 0), 0)).toBe(2220000);
    const fromLog = p.odometer.filter((o) => o.ref.startsWith("Odometer Log"));
    expect(fromLog.length).toBe(8);
    // The Aug 6 reading misfiled under NEP in the Expense Log is not duplicated
    expect(p.odometer.filter((o) => o.data.reading === 32595).map((o) => o.data.vehicle)).toEqual(["NFS"]);
  });
});
