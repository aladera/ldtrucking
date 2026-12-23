import { describe, it, expect, beforeAll, afterAll } from "vitest";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/ldtrucking_test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-1234";

const { db, pool, schema } = await import("@/db");
const { migrate } = await import("drizzle-orm/node-postgres/migrator");
const { sql, eq, like } = await import("drizzle-orm");
const P = await import("@/lib/server/payroll");
const { employeeSchema, loanSchema, payrollRunSchema, payrollItemInputSchema } = await import("@/lib/validation");
const { sssContribution, philhealthContribution, pagibigContribution } = await import("@/lib/payroll");

const peso = (n: number) => Math.round(n * 100);
let user: { id: string; name: string };
let driver: { id: string }, helper: { id: string };

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  await db.execute(sql`truncate table payroll_loan_deductions, payroll_items, payroll_runs, employee_loans, employees, audit_logs, expenses, expense_categories, settings, users cascade`);
  const [u] = await db.insert(schema.users).values({ email: "p@test.ph", name: "Payroll Tester", role: "FINANCE", passwordHash: "x" }).returning();
  user = { id: u.id, name: u.name };
  for (const n of ["Base Salary", "Overtime Pay", "Double Trip Pay"]) await db.insert(schema.expenseCategories).values({ name: n });
  driver = await P.saveEmployee(user, null, employeeSchema.parse({ name: "Juan Driver", position: "Driver", vehicle: "NFS", dailyRate: "750", tripRate: "500", active: "on" }));
  helper = await P.saveEmployee(user, null, employeeSchema.parse({ name: "Pedro Helper", position: "Helper", vehicle: "NFS", dailyRate: "610", active: "on", isMinimumWageEarner: "on" }));
  await P.saveLoan(user, null, loanSchema.parse({ employeeId: driver.id, type: "CASH_ADVANCE", principal: "1500", deductionPerRun: "1000", startDate: "2026-11-01", active: "on" }));
});
afterAll(async () => { await pool.end(); });

const run = (start: string, end: string, pay: string, extra: Record<string, string> = {}) => payrollRunSchema.parse({ periodStart: start, periodEnd: end, payDate: pay, ...extra });
const input = (o: Record<string, string>) => payrollItemInputSchema.parse(o);

describe("weekly payroll", () => {
  let w1 = "", w4 = "";
  it("creates a run with every active employee and computes pay, trips, OT and loans", async () => {
    w1 = (await P.createRun(user, run("2026-11-30", "2026-12-06", "2026-12-07"))).id;
    let r = (await P.getRun(w1))!;
    expect(r.items).toHaveLength(2);
    const d = r.items.find((i) => i.employeeId === driver.id)!, h = r.items.find((i) => i.employeeId === helper.id)!;
    await P.saveRunInputs(user, w1, [
      { itemId: d.id, ...input({ daysWorked: "6", trips: "2", otHours: "4" }) },
      { itemId: h.id, ...input({ daysWorked: "6", otherDeductions: "100" }) },
    ]);
    r = (await P.getRun(w1))!;
    const dd = r.items.find((i) => i.employeeId === driver.id)!;
    expect(dd.basicPay).toBe("4500.00");
    expect(dd.tripPay).toBe("1000.00");
    expect(dd.otPay).toBe("468.76"); // 750/8×1.25 = 117.19 × 4
    expect(dd.sssEe).toBe("0.00"); // contributions not deducted in this run
    expect(dd.loanDeductions).toBe("1000.00");
    expect(Number(dd.withholdingTax)).toBeGreaterThan(0);
    const hh = r.items.find((i) => i.employeeId === helper.id)!;
    expect(hh.withholdingTax).toBe("0.00"); // minimum wage earner
    expect(hh.netPay).toBe("3560.00");
  });

  it("finalizes and posts gross pay to Expenses per vehicle; blocks edits until reopened", async () => {
    const posted = await P.finalizeRun(user, w1);
    const exp = await db.select().from(schema.expenses).where(eq(schema.expenses.importRef, `payroll:${w1}`));
    expect(exp.reduce((a, e) => a + peso(Number(e.amount)), 0)).toBe(posted);
    expect(posted).toBe(peso(4500 + 1000 + 468.76 + 3660));
    expect(exp.every((e) => e.vehicle === "NFS")).toBe(true);
    const r = (await P.getRun(w1))!;
    await expect(P.saveRunInputs(user, w1, [{ itemId: r.items[0].id, ...input({ daysWorked: "1" }) }])).rejects.toThrow(/finalized/);
    const loans = await P.loansWithBalance(driver.id);
    expect(loans[0].balance).toBe(peso(500));
  });

  it("refuses overlapping pay periods", async () => {
    await expect(P.createRun(user, run("2026-12-05", "2026-12-11", "2026-12-12"))).rejects.toThrow(/overlaps/);
  });

  it("deducts the month's contributions in the last run using month-to-date pay; loan stops at its balance", async () => {
    const w2 = (await P.createRun(user, run("2026-12-07", "2026-12-13", "2026-12-14"))).id;
    let r = (await P.getRun(w2))!;
    await P.saveRunInputs(user, w2, r.items.map((i) => ({ itemId: i.id, ...input({ daysWorked: "6" }) })));
    await P.finalizeRun(user, w2);
    w4 = (await P.createRun(user, run("2026-12-21", "2026-12-27", "2026-12-28", { deductContributions: "on" }))).id;
    r = (await P.getRun(w4))!;
    await P.saveRunInputs(user, w4, r.items.map((i) => ({ itemId: i.id, ...input({ daysWorked: "6" }) })));
    r = (await P.getRun(w4))!;
    const d = r.items.find((i) => i.employeeId === driver.id)!;
    // December gross for the driver = (4500+1000+468.76) + 4500 + 4500 = 14,968.76; basic = 13,500
    const R = (await import("@/lib/server/settings")).DEFAULT_SETTINGS.payrollRates;
    expect(peso(Number(d.sssEe))).toBe(sssContribution(peso(14968.76), R).ee);
    expect(peso(Number(d.ec))).toBe(peso(30)); // MSC 15,000
    expect(peso(Number(d.phicEe))).toBe(philhealthContribution(peso(13500), R).ee);
    expect(peso(Number(d.hdmfEe))).toBe(pagibigContribution(peso(13500), R).ee);
    const loans = await P.loansWithBalance(driver.id);
    expect(loans[0].balance).toBe(0); // second deduction of ₱500 happened in run 2
    expect(d.loanDeductions).toBe("0.00");
  });

  it("finalized run cannot be reopened while a later run of the same month is finalized", async () => {
    await P.finalizeRun(user, w4);
    await expect(P.reopenRun(user, w1)).rejects.toThrow(/later pay run/);
    await P.reopenRun(user, w4);
    expect(await db.select().from(schema.expenses).where(eq(schema.expenses.importRef, `payroll:${w4}`))).toHaveLength(0);
    await P.finalizeRun(user, w4);
    const rem = await P.remittances("2026-12");
    const sss = rem.agencies[0];
    expect(sss.employee).toBe(rem.totals.sssEe);
    expect(rem.rows).toHaveLength(2);
  });

  it("pays the 13th month (1/12 of basic) and produces year-end figures", async () => {
    const w5 = (await P.createRun(user, run("2026-12-14", "2026-12-20", "2026-12-21", { includeThirteenth: "on" }))).id;
    const r = (await P.getRun(w5))!;
    const d = r.items.find((i) => i.employeeId === driver.id)!;
    // basic this year so far: 4500×3 finalized (+0 now) → 13,500 / 12 = 1,125
    expect(d.thirteenthMonth).toBe("1125.00");
    await P.finalizeRun(user, w5);
    const ye = await P.yearEnd(2026);
    const row = ye.find((x) => x.employeeId === driver.id)!;
    expect(row.thirteenthPaid).toBe(peso(1125));
    expect(row.thirteenthBalance).toBe(0);
    expect(row.taxable).toBe(row.gross - row.exempt13 - row.eeContrib);
    const exp13 = await db.select().from(schema.expenses).where(like(schema.expenses.description, "%13th month%"));
    expect(exp13.length).toBe(1);
  });
});

describe("employees module and pay rates", () => {
  it("adds an employee record without pay, keeps them out of pay runs until a rate is set", async () => {
    const E = await import("@/lib/server/employees");
    const { employeeProfileSchema, payRatesSchema } = await import("@/lib/validation");
    const rec = await E.saveEmployeeProfile(user, null, employeeProfileSchema.parse({
      name: "Mario Reliever", employeeNo: "D-009", position: "Driver", vehicle: "NIG", active: "on", mobile: "0917 000 0000", licenseExpiry: "2027-03-01",
    }));
    expect(rec.dailyRate).toBe("0.00");
    expect((await P.listEmployees(true)).some((e) => e.id === rec.id)).toBe(false);

    // employee numbers must be unique
    await expect(E.saveEmployeeProfile(user, null, employeeProfileSchema.parse({ name: "Other", employeeNo: "D-009", position: "Helper", vehicle: "NIG", active: "on" }))).rejects.toThrow(/already used/);

    // editing the record never touches pay; setting pay never touches the record
    await P.savePayRates(user, rec.id, payRatesSchema.parse({ dailyRate: "800", tripRate: "" }));
    await E.saveEmployeeProfile(user, rec.id, employeeProfileSchema.parse({ name: "Mario Reliever", employeeNo: "D-009", position: "Driver", vehicle: "NIG", active: "on", mobile: "0918 111 1111" }));
    const after = (await P.getEmployee(rec.id))!;
    expect(after).toMatchObject({ dailyRate: "800.00", mobile: "0918 111 1111", licenseExpiry: null });
    expect((await P.listEmployees(true)).some((e) => e.id === rec.id)).toBe(true);

    // a past separation date makes the employee inactive
    await E.saveEmployeeProfile(user, rec.id, employeeProfileSchema.parse({ name: "Mario Reliever", position: "Driver", vehicle: "NIG", active: "on", hireDate: "2026-01-05", dateSeparated: "2026-11-30" }));
    expect((await P.getEmployee(rec.id))!.active).toBe(false);
    expect((await E.listEmployeeProfiles({ status: "inactive", q: "mario" })).map((e) => e.id)).toEqual([rec.id]);
  });
});

describe("pay rate on the employee form", () => {
  it("saves pay with the record on add and edit; leaving pay out keeps the existing rate", async () => {
    const E = await import("@/lib/server/employees");
    const { employeeProfileSchema, employeePaySchema } = await import("@/lib/validation");
    const prof = { name: "Pedro Helper", position: "Helper", vehicle: "NEP", active: "on" };
    const rec = await E.saveEmployeeProfile(user, null, employeeProfileSchema.parse(prof), employeePaySchema.parse({ dailyRate: "650", tripRate: "", otHourlyRate: "" }));
    expect(rec).toMatchObject({ dailyRate: "650.00", tripRate: "0.00", otHourlyRate: null, isMinimumWageEarner: false });
    expect((await P.listEmployees(true)).some((e) => e.id === rec.id)).toBe(true);

    await E.saveEmployeeProfile(user, rec.id, employeeProfileSchema.parse(prof), employeePaySchema.parse({ dailyRate: "700", tripRate: "300", otHourlyRate: "100", isMinimumWageEarner: "on" }));
    expect(await P.getEmployee(rec.id)).toMatchObject({ dailyRate: "700.00", tripRate: "300.00", otHourlyRate: "100.00", isMinimumWageEarner: true });

    // a save without the Pay section (user without payroll access) leaves pay alone
    await E.saveEmployeeProfile(user, rec.id, employeeProfileSchema.parse({ ...prof, mobile: "0917 222 2222" }));
    expect(await P.getEmployee(rec.id)).toMatchObject({ dailyRate: "700.00", tripRate: "300.00", mobile: "0917 222 2222" });

    // blank pay is allowed: the employee is simply not on payroll yet
    const none = await E.saveEmployeeProfile(user, null, employeeProfileSchema.parse({ ...prof, name: "New Hire" }), employeePaySchema.parse({ dailyRate: "", tripRate: "" }));
    expect(none.dailyRate).toBe("0.00");
  });
});

describe("government remittances", () => {
  it("shows what to remit per agency, records the payment, and clears the reminder", async () => {
    const Rm = await import("@/lib/server/remittance");
    const { saveSettings, DEFAULT_REMITTANCE_SETUP } = await import("@/lib/server/settings");
    await saveSettings({ remittanceSetup: { ...DEFAULT_REMITTANCE_SETUP, SSS: { ...DEFAULT_REMITTANCE_SETUP.SSS, employerNo: "03-1234567-8", dueDay: 10 } } });

    const rem = await P.remittances("2026-12");
    let board = await Rm.remittanceBoard("2026-12", "2027-01-12");
    const sss = board.find((b) => b.key === "SSS")!;
    expect(sss.total).toBe(rem.totals.sssEe + rem.totals.sssEr + rem.totals.ec);
    expect(sss.due).toBe("2027-01-10");
    expect(sss.state).toBe("overdue");
    expect(board.find((b) => b.key === "PHILHEALTH")!.state).toBe("open"); // no due day set → no reminder
    expect((await Rm.remittanceAlerts("2027-01-12")).map((a) => `${a.key}:${a.state}`)).toEqual(["SSS:overdue"]);

    const pay = await Rm.markRemittancePaid(user, "SSS", "2026-12", { amount: sss.total, paidOn: "2027-01-11", referenceNo: "PRN-001", notes: null });
    board = await Rm.remittanceBoard("2026-12", "2027-01-12");
    expect(board.find((b) => b.key === "SSS")!.state).toBe("paid");
    expect(await Rm.remittanceAlerts("2027-01-12")).toEqual([]);

    // marking again updates the same record; undo removes it
    await Rm.markRemittancePaid(user, "SSS", "2026-12", { amount: sss.total, paidOn: "2027-01-11", referenceNo: "PRN-002", notes: null });
    expect((await db.select().from(schema.remittancePayments)).map((r) => r.referenceNo)).toEqual(["PRN-002"]);
    await Rm.undoRemittancePaid(user, pay.id);
    expect(await db.select().from(schema.remittancePayments)).toHaveLength(0);

    const lines = Rm.agencyLines("PAGIBIG", rem.rows);
    expect(lines.reduce((t, l) => t + l.total, 0)).toBe(rem.totals.hdmfEe + rem.totals.hdmfEr);
  });
});
