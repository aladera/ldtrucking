// Integration tests against a real PostgreSQL database (TEST_DATABASE_URL, default
// postgresql://postgres:postgres@localhost:5432/ldtrucking_test). The schema is
// migrated and all tables are emptied before the run.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/ldtrucking_test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-1234";

const { db, pool, schema } = await import("@/db");
const { migrate } = await import("drizzle-orm/node-postgres/migrator");
const { sql, eq } = await import("drizzle-orm");
const svc = await import("@/lib/server/services");
const { bankLedger } = await import("@/lib/server/queries/ledgers");
const { listExpenses } = await import("@/lib/server/queries/expenses");
const { allCashIns, cashInTotals } = await import("@/lib/server/queries/cashin");
const { dashboardData, monthlySummary, vehicleSummary } = await import("@/lib/server/queries/summary");
const { budgetData } = await import("@/lib/server/queries/ledgers");
const { resolveRange } = await import("@/lib/dates");
const { expenseSchema, cashInSchema, bankTxSchema } = await import("@/lib/validation");
const { parseWorkbook } = await import("@/lib/import/parse");
const { markDuplicates, commitImport, rollbackImport, sheetCounts } = await import("@/lib/import/commit");

let user: { id: string; name: string; email: string; role: "ADMIN" };
const cats: Record<string, string> = {};
const CATS = ["Fuel", "Base Salary", "Overtime Pay", "Double Trip Pay", "Maintenance & Repairs", "Parking Fee", "Monthly Amortization", "Training Fee", "Legal Expenses", "Registration & Compliance", "Others / Miscellaneous"];

const expense = (o: Record<string, string>) => expenseSchema.parse({ date: "2026-03-05", description: "Diesel – NFS", vehicle: "NFS", categoryId: cats.Fuel, amount: "2500.50", ...o });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  await db.execute(sql`truncate table audit_logs, attachments, bank_statement_balances, bank_transactions, cash_ins, bank_accounts, expenses, expense_categories, budget_entries, vat_payments, accounting_fees, odometer_readings, import_batches, settings, users cascade`);
  const [u] = await db.insert(schema.users).values({ email: "t@test.ph", name: "Tester", role: "ADMIN", passwordHash: "x" }).returning();
  user = { id: u.id, name: u.name, email: u.email, role: "ADMIN" };
  for (const [i, n] of CATS.entries()) { const [c] = await db.insert(schema.expenseCategories).values({ name: n, sortOrder: i }).returning(); cats[n] = c.id; }
});
afterAll(async () => { await pool.end(); });

describe("expenses CRUD → summaries update", () => {
  it("creates, edits and deletes an expense with audit trail; dashboard & summaries follow", async () => {
    const a = await svc.createExpense(user, expense({ odometer: "40000", liters: "40" }));
    await svc.createExpense(user, expense({ vehicle: "NEP", description: "Brake pads – NEP", categoryId: cats["Maintenance & Repairs"], amount: "8000" }));
    const range = resolveRange("custom", "2026-03-01", "2026-03-31");
    let d = await dashboardData(range);
    expect(d.kpis.totalExpenses).toBe(250050 + 800000);
    expect(d.kpis.fuel).toBe(250050);
    expect(d.kpis.maintenance).toBe(800000);

    await svc.updateExpense(user, a.id, expense({ amount: "3000.00" }));
    d = await dashboardData(range);
    expect(d.kpis.totalExpenses).toBe(300000 + 800000);
    const ms = await monthlySummary(2026);
    expect(ms.monthTotals[2]).toBe(1100000);
    const vs = await vehicleSummary("2026-01-01", "2026-12-31");
    expect(vs.totals[0]).toBe(300000); // NFS
    expect(vs.totals[1]).toBe(800000); // NEP

    await svc.deleteExpense(user, a.id);
    d = await dashboardData(range);
    expect(d.kpis.totalExpenses).toBe(800000);
    const logs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, a.id));
    expect(logs.map((l) => l.action).sort()).toEqual(["CREATE", "DELETE", "UPDATE"]);
    expect(logs.find((l) => l.action === "UPDATE")!.summary).toContain("amount");
  });

  it("feeds the odometer log from fuel expenses and keeps it in sync", async () => {
    const e = await svc.createExpense(user, expense({ odometer: "50000", liters: "45.5", date: "2026-03-10" }));
    let [o] = await db.select().from(schema.odometerReadings).where(eq(schema.odometerReadings.importRef, `exp:${e.id}`));
    expect(o.reading).toBe(50000);
    await svc.updateExpense(user, e.id, expense({ odometer: "50100", date: "2026-03-10" }));
    [o] = await db.select().from(schema.odometerReadings).where(eq(schema.odometerReadings.importRef, `exp:${e.id}`));
    expect(o.reading).toBe(50100);
    await svc.deleteExpense(user, e.id);
    expect(await db.select().from(schema.odometerReadings).where(eq(schema.odometerReadings.importRef, `exp:${e.id}`))).toHaveLength(0);
  });

  it("asks for fuel details on new fuel expenses and for confirmation of a lower reading", async () => {
    await expect(svc.createExpense(user, expense({ date: "2026-05-01" }))).rejects.toMatchObject({ fields: { odometer: expect.any(String), liters: expect.any(String) } });
    const first = await svc.createExpense(user, expense({ date: "2026-05-02", odometer: "60000", liters: "50" }));
    const err = await svc.createExpense(user, expense({ date: "2026-05-03", odometer: "59000", liters: "40" })).catch((e) => e);
    expect(err.fields.odometer).toMatch(/Lower than the previous reading \(60,000 km/);
    const ok = await svc.createExpense(user, expense({ date: "2026-05-03", odometer: "59000", liters: "40", confirmOdometer: "on" }));
    expect(ok.liters).toBe("40.00");
    // editing the first one keeps working: its own reading is not "previous" to itself, and old records need no liters
    await svc.updateExpense(user, first.id, expense({ date: "2026-05-02", odometer: "60010" }));
    // shared / non-fuel expenses never ask
    await svc.createExpense(user, expense({ date: "2026-05-04", vehicle: "SHARED" }));
    for (const r of [first, ok]) await svc.deleteExpense(user, r.id);
  });

  it("filters, sorts, paginates and totals the expense list", async () => {
    for (let i = 0; i < 30; i++) await svc.createExpense(user, expense({ date: `2026-04-${String((i % 28) + 1).padStart(2, "0")}`, description: `Parking ${i}`, vehicle: "SHARED", categoryId: cats["Parking Fee"], amount: String(100 + i) }));
    const page1 = await listExpenses({ categoryId: cats["Parking Fee"], sort: "amount", dir: "desc" });
    expect(page1.total).toBe(30);
    expect(page1.rows).toHaveLength(25);
    expect(page1.rows[0].amount).toBe(12900);
    expect(page1.totalAmount).toBe((100 * 30 + (29 * 30) / 2) * 100);
    const page2 = await listExpenses({ categoryId: cats["Parking Fee"], page: "2" });
    expect(page2.rows).toHaveLength(5);
    const searched = await listExpenses({ q: "Parking 1" });
    expect(searched.total).toBe(11); // 1, 10–19
    const ranged = await listExpenses({ from: "2026-04-01", to: "2026-04-02", vehicle: "SHARED" });
    expect(ranged.total).toBe(4); // i = 0, 1, 28, 29 fall on Apr 1–2
    const minmax = await listExpenses({ min: "120", max: "125", categoryId: cats["Parking Fee"] });
    expect(minmax.total).toBe(6);
  });
});

describe("bank running balance, deposits and double counting", () => {
  let acctId = "";
  it("recalculates subsequent balances on insert, edit, delete and back-dated entries", async () => {
    const a = await svc.saveBankAccount(user, null, { name: "Test BDO", bankName: "BDO", accountNoLast4: null, openingBalance: 100000_00, openingDate: "2026-07-01" });
    acctId = a.id;
    const t1 = await svc.createBankTx(user, bankTxSchema.parse({ bankAccountId: acctId, date: "2026-07-05", cashOut: "20000", affectsBalance: "yes", description: "Fee" }));
    await svc.createBankTx(user, bankTxSchema.parse({ bankAccountId: acctId, date: "2026-07-10", cashIn: "50000", affectsBalance: "yes", description: "Deposit" }));
    await svc.createBankTx(user, bankTxSchema.parse({ bankAccountId: acctId, date: "2026-07-10", cashOut: "30000", affectsBalance: "no", description: "Netted budget" }));
    let l = (await bankLedger(acctId))!;
    expect(l.ledger.map((r) => r.balance)).toEqual([80000_00, 130000_00, 130000_00]);
    // back-dated entry goes into chronological position
    await svc.createBankTx(user, bankTxSchema.parse({ bankAccountId: acctId, date: "2026-07-02", cashOut: "5000", affectsBalance: "yes", description: "Old fee" }));
    l = (await bankLedger(acctId))!;
    expect(l.ledger.map((r) => r.description)).toEqual(["Old fee", "Fee", "Deposit", "Netted budget"]);
    expect(l.current).toBe(125000_00);
    await svc.updateBankTx(user, t1.id, bankTxSchema.parse({ bankAccountId: acctId, date: "2026-07-05", cashOut: "10000", affectsBalance: "yes", description: "Fee" }));
    expect((await bankLedger(acctId))!.current).toBe(135000_00);
    await svc.deleteBankTx(user, t1.id);
    expect((await bankLedger(acctId))!.current).toBe(145000_00);
    // changing the beginning balance shifts everything
    await svc.saveBankAccount(user, acctId, { name: "Test BDO", bankName: "BDO", accountNoLast4: null, openingBalance: 0, openingDate: "2026-07-01" });
    expect((await bankLedger(acctId))!.current).toBe(45000_00);
  });

  it("a collection does not move the bank balance until deposited, and can be deposited only once", async () => {
    const before = (await bankLedger(acctId))!.current;
    const ci = await svc.createCashIn(user, cashInSchema.parse({ client: "ACME", category: "CUSTOMER_BILLING", billingPeriod: "Jul 1 - 15", periodStart: "2026-07-01", periodEnd: "2026-07-15", billedAmount: "102000", grossAmount: "102000", taxAmount: "2000", date: "2026-08-20" }));
    expect((await bankLedger(acctId))!.current).toBe(before);
    let rows = await allCashIns();
    let row = rows.find((r) => r.id === ci.id)!;
    expect(row.netAmount).toBe(100000_00);
    expect(row.status).toBe("Collected");
    expect(cashInTotals(rows).undeposited).toBe(100000_00);

    await svc.recordDeposit(user, ci.id, { bankAccountId: acctId, date: "2026-08-21" });
    expect((await bankLedger(acctId))!.current).toBe(before + 100000_00);
    await expect(svc.recordDeposit(user, ci.id, { bankAccountId: acctId, date: "2026-08-22" })).rejects.toThrow(/cannot be deposited twice/);
    rows = await allCashIns();
    row = rows.find((r) => r.id === ci.id)!;
    expect(row.depositDate).toBe("2026-08-21");
    expect(cashInTotals(rows).undeposited).toBe(0);
    // dashboard: collection counted once in Cash In, deposit counted once in bank
    const d = await dashboardData(resolveRange("custom", "2026-08-01", "2026-08-31"));
    expect(d.kpis.totalCashIn).toBe(100000_00);
    expect(d.kpis.bankBalance).toBe(before + 100000_00);
    // deleting a deposited collection is blocked
    await expect(svc.deleteCashIn(user, ci.id)).rejects.toThrow(/deposit/);
  });

  it("detects duplicate collections unless confirmed", async () => {
    const dup = cashInSchema.parse({ client: "ACME", category: "CUSTOMER_BILLING", billingPeriod: "Jul 1 - 15", grossAmount: "102000", taxAmount: "2000", date: "2026-08-20" });
    await expect(svc.createCashIn(user, dup)).rejects.toBeInstanceOf(svc.DuplicateError);
    const sameRef = cashInSchema.parse({ client: "Other", category: "CHECK_DEPOSIT", referenceNo: "CHK-1", netAmount: "500", date: "2026-08-01" });
    await svc.createCashIn(user, sameRef);
    await expect(svc.createCashIn(user, { ...sameRef, netAmount: 60000 })).rejects.toBeInstanceOf(svc.DuplicateError);
    const confirmed = await svc.createCashIn(user, { ...dup, confirmDuplicate: true });
    expect(confirmed.id).toBeTruthy();
  });

  it("derives Pending / Overdue from expected collection dates", async () => {
    const p = await svc.createCashIn(user, cashInSchema.parse({ client: "ACME", category: "CUSTOMER_BILLING", billingPeriod: "Jan 1 - 15", periodStart: "2026-01-01", periodEnd: "2026-01-15", billedAmount: "1000" }));
    const r = (await allCashIns()).find((x) => x.id === p.id)!;
    expect(r.status).toBe("Overdue"); // term is 45 days → due Mar 1, 2026, long past
    expect(r.balance).toBe(1000_00);
  });
});

describe("budget", () => {
  it("Remaining = beginning + allocations − expenses, recalculated after edits", async () => {
    const { saveSettings } = await import("@/lib/server/settings");
    await saveSettings({ budgetBeginningBalance: 100000_00, budgetBeginningDate: "2026-02-01" });
    const e1 = await svc.createBudgetEntry(user, { date: "2026-02-07", type: "WEEKLY_EXPENSE", amount: 60000_00, dateCoverage: null, coverageStart: null, coverageEnd: null, statedBalance: 40000_00, remarks: null });
    await svc.createBudgetEntry(user, { date: "2026-02-08", type: "ALLOCATION", amount: 50000_00, dateCoverage: null, coverageStart: null, coverageEnd: null, statedBalance: 90100_00, remarks: null });
    let b = await budgetData();
    expect(b.totals.remaining).toBe(90000_00);
    expect(b.ledger[1].variance).toBe(100_00);
    expect(b.ledger[1].varianceFlag).toBe(true);
    await svc.updateBudgetEntry(user, e1.id, { date: "2026-02-07", type: "WEEKLY_EXPENSE", amount: 200000_00, dateCoverage: null, coverageStart: null, coverageEnd: null, statedBalance: null, remarks: null });
    b = await budgetData();
    expect(b.totals.remaining).toBe(-50000_00);
    expect(b.totals.overBudget).toBe(true);
    const d = await dashboardData(resolveRange("ytd"));
    expect(d.alerts.some((a) => a.text.includes("exceed the allocated budget"))).toBe(true);
  });
});

const WB = process.env.WORKBOOK_PATH ?? "tests/fixtures/TruckingDashboard.xlsx";
describe.skipIf(!existsSync(WB))("Excel import end-to-end", () => {
  it("imports the workbook, flags a re-import as duplicates, and rolls back cleanly", async () => {
    await db.execute(sql`truncate table bank_statement_balances, bank_transactions, cash_ins, bank_accounts, expenses, budget_entries, vat_payments, accounting_fees, odometer_readings, import_batches, settings cascade`);
    const parsed = await markDuplicates(await parseWorkbook(readFileSync(WB), { categories: CATS }));
    const [batch] = await db.insert(schema.importBatches).values({ fileName: "t.xlsx", payload: parsed as never }).returning();
    const counts = await commitImport(user, batch.id, parsed, ["expenses", "collections", "bank", "budget", "vat", "fees", "odometer"]);
    expect(counts).toMatchObject({ expenses: 482, collections: 22, bank: 9, budget: 33, vat: 4, fees: 12 });

    const all = await dashboardData(resolveRange("all"));
    expect(all.kpis.totalExpenses).toBe(287851072);
    expect(all.kpis.bankBalance).toBe(70582102);
    expect(all.kpis.availableBudget).toBe(12463428);
    const ms = await monthlySummary(2026);
    expect(ms.monthTotals.slice(0, 7)).toEqual([34268752, 29896041, 32776649, 32350897, 37119687, 31671242, 31234194]); // Jan–Jul = workbook
    expect(ms.cashflow[0].cashIn).toBe(46783329); // workbook Cash Flow, January

    // the two linked deposits are not double counted: collections total unaffected, bank exact
    const ci = await allCashIns();
    expect(ci.filter((c) => c.depositId).length).toBe(2);
    expect(cashInTotals(ci).collected).toBe(440662215);

    // re-import: everything is detected as already present
    const again = await markDuplicates(await parseWorkbook(readFileSync(WB), { categories: CATS }));
    const c = sheetCounts(again);
    expect(c.every((x) => x.ready === 0)).toBe(true);

    await rollbackImport(user, batch.id);
    const after = await dashboardData(resolveRange("all"));
    expect(after.kpis.totalExpenses).toBe(0);
    expect(after.kpis.bankBalance).toBeNull();
  });
});
