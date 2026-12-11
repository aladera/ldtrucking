// Payroll: employees, loans / cash advances, weekly pay runs, posting to Expenses,
// remittance summaries, 13th-month pay and year-end (BIR 2316) figures.
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { centsToDb, toCents, toCentsOrNull, type Cents } from "@/lib/money";
import { computeItem, thirteenthMonthDue, annualize, EMPTY_MTD, type MonthToDate } from "@/lib/payroll";
import { formatDate } from "@/lib/dates";
import { peso } from "@/lib/money";
import { audit } from "./audit";
import { UserError } from "./action";
import { getSettings } from "./settings";
import type { CurrentUser } from "./auth";
import type { z } from "zod";
import type { employeeSchema, payRatesSchema, loanSchema, payrollRunSchema, payrollItemInputSchema } from "@/lib/validation";

type Actor = Pick<CurrentUser, "id" | "name">;
const E = schema.employees, L = schema.employeeLoans, R = schema.payrollRuns, I = schema.payrollItems, D = schema.payrollLoanDeductions;
const m = (c: Cents | null | undefined) => (c === null || c === undefined ? null : centsToDb(c));

// ================================================================== Employees
/** Active employees with a pay rate set — the ones that go into pay runs. */
const payable = and(eq(E.active, true), sql`(${E.dailyRate} > 0 or ${E.tripRate} > 0)`);

/** All employees, or with `payableOnly` just the active ones that have a pay rate (the ones pay runs include). */
export async function listEmployees(payableOnly = false) {
  const rows = await db.select().from(E).where(payableOnly ? payable : undefined).orderBy(desc(E.active), asc(E.name));
  return rows.map((e) => ({ ...e, dailyRateC: toCents(e.dailyRate), tripRateC: toCents(e.tripRate), otHourlyRateC: toCentsOrNull(e.otHourlyRate) }));
}
export async function getEmployee(id: string) {
  const [e] = await db.select().from(E).where(eq(E.id, id));
  return e ?? null;
}

type EmployeeInput = z.infer<typeof employeeSchema>;
export async function saveEmployee(user: Actor, id: string | null, v: EmployeeInput) {
  const vals = { ...v, dailyRate: centsToDb(v.dailyRate), tripRate: centsToDb(v.tripRate ?? 0), otHourlyRate: m(v.otHourlyRate) };
  return db.transaction(async (tx) => {
    if (id) {
      const [before] = await tx.select().from(E).where(eq(E.id, id));
      if (!before) throw new UserError("Employee not found.");
      const [after] = await tx.update(E).set({ ...vals, updatedById: user.id }).where(eq(E.id, id)).returning();
      await audit(tx, user, "UPDATE", "employee", id, `Updated employee ${v.name}`, before, after);
      return after;
    }
    const [row] = await tx.insert(E).values({ ...vals, createdById: user.id, updatedById: user.id }).returning();
    await audit(tx, user, "CREATE", "employee", row.id, `Added employee ${v.name} (${v.position}, ₱${vals.dailyRate}/day)`, undefined, row);
    return row;
  });
}

type PayRatesInput = z.infer<typeof payRatesSchema>;
/** Pay settings only — the employee record itself is edited in the Employees module. */
export async function savePayRates(user: Actor, id: string, v: PayRatesInput) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(E).where(eq(E.id, id));
    if (!before) throw new UserError("Employee not found.");
    const vals = { dailyRate: centsToDb(v.dailyRate ?? 0), tripRate: centsToDb(v.tripRate ?? 0), otHourlyRate: m(v.otHourlyRate), isMinimumWageEarner: v.isMinimumWageEarner };
    const [after] = await tx.update(E).set({ ...vals, updatedById: user.id }).where(eq(E.id, id)).returning();
    await audit(tx, user, "UPDATE", "employee", id, `Updated pay rates of ${before.name} (₱${vals.dailyRate}/day, ₱${vals.tripRate}/trip)`, before, after);
    return after;
  });
}

// ================================================================== Loans & cash advances
export const LOAN_LABELS: Record<string, string> = { CASH_ADVANCE: "Cash advance", SSS_LOAN: "SSS loan", PAGIBIG_LOAN: "Pag-IBIG loan", OTHER: "Other deduction" };

/** Loans with amounts deducted so far (finalized runs only) and the balance left. */
export async function loansWithBalance(employeeId?: string) {
  const rows = await db.select({
    loan: L, employeeName: E.name,
    paid: sql<string>`coalesce((select sum(d.amount) from payroll_loan_deductions d join payroll_items i on i.id = d.item_id join payroll_runs r on r.id = i.run_id where d.loan_id = "employee_loans"."id" and r.status = 'FINALIZED'), 0)`,
    pending: sql<string>`coalesce((select sum(d.amount) from payroll_loan_deductions d join payroll_items i on i.id = d.item_id join payroll_runs r on r.id = i.run_id where d.loan_id = "employee_loans"."id" and r.status = 'DRAFT'), 0)`,
  }).from(L).innerJoin(E, eq(E.id, L.employeeId)).where(employeeId ? eq(L.employeeId, employeeId) : undefined).orderBy(desc(L.startDate));
  return rows.map((r) => {
    const principal = toCents(r.loan.principal), paid = toCents(r.paid);
    return { ...r.loan, employeeName: r.employeeName, principalC: principal, perRunC: toCents(r.loan.deductionPerRun), paid, pending: toCents(r.pending), balance: principal - paid };
  });
}

type LoanInput = z.infer<typeof loanSchema>;
export async function saveLoan(user: Actor, id: string | null, v: LoanInput) {
  const vals = { ...v, principal: centsToDb(v.principal), deductionPerRun: centsToDb(v.deductionPerRun) };
  return db.transaction(async (tx) => {
    if (id) {
      const [before] = await tx.select().from(L).where(eq(L.id, id));
      const [after] = await tx.update(L).set({ ...vals, updatedById: user.id }).where(eq(L.id, id)).returning();
      await audit(tx, user, "UPDATE", "employee_loan", id, `Updated ${LOAN_LABELS[v.type].toLowerCase()} (${peso(v.principal)})`, before, after);
      return after;
    }
    const [row] = await tx.insert(L).values({ ...vals, createdById: user.id, updatedById: user.id }).returning();
    await audit(tx, user, "CREATE", "employee_loan", row.id, `Added ${LOAN_LABELS[v.type].toLowerCase()} of ${peso(v.principal)}, ${peso(v.deductionPerRun)} per pay run`, undefined, row);
    return row;
  });
}
export async function deleteLoan(user: Actor, id: string) {
  return db.transaction(async (tx) => {
    const used = await tx.select({ n: sql<number>`count(*)::int` }).from(D).where(eq(D.loanId, id));
    if (used[0].n > 0) throw new UserError("Deductions have already been made for this loan. Deactivate it instead of deleting it.");
    const [row] = await tx.delete(L).where(eq(L.id, id)).returning();
    if (row) await audit(tx, user, "DELETE", "employee_loan", id, `Deleted ${LOAN_LABELS[row.type].toLowerCase()} of ₱${row.principal}`, row);
  });
}

// ================================================================== Pay runs
export async function listRuns() {
  return db.select({
    run: R,
    employees: sql<number>`(select count(*)::int from payroll_items i where i.run_id = ${R.id})`,
    gross: sql<string>`(select coalesce(sum(gross),0) from payroll_items i where i.run_id = ${R.id})`,
    net: sql<string>`(select coalesce(sum(net_pay),0) from payroll_items i where i.run_id = ${R.id})`,
  }).from(R).orderBy(desc(R.payDate), desc(R.createdAt));
}

export async function getRun(id: string) {
  const [run] = await db.select().from(R).where(eq(R.id, id));
  if (!run) return null;
  const items = await db.select({ item: I, name: E.name, position: E.position, employeeNo: E.employeeNo }).from(I).innerJoin(E, eq(E.id, I.employeeId))
    .where(eq(I.runId, id)).orderBy(asc(E.name));
  const deds = items.length ? await db.select({ d: D, type: L.type, description: L.description }).from(D).innerJoin(L, eq(L.id, D.loanId))
    .where(inArray(D.itemId, items.map((x) => x.item.id))) : [];
  return { run, items: items.map((x) => ({ ...x.item, name: x.name, position: x.position, employeeNo: x.employeeNo, loans: deds.filter((d) => d.d.itemId === x.item.id).map((d) => ({ ...d.d, type: d.type, description: d.description })) })) };
}

type RunInput = z.infer<typeof payrollRunSchema>;
export async function createRun(user: Actor, v: RunInput) {
  return db.transaction(async (tx) => {
    const overlap = await tx.select().from(R).where(and(lte(R.periodStart, v.periodEnd), gte(R.periodEnd, v.periodStart)));
    if (overlap.length) throw new UserError(`This period overlaps the pay run for ${formatDate(overlap[0].periodStart)} – ${formatDate(overlap[0].periodEnd)}.`);
    const emps = await tx.select().from(E).where(payable);
    if (!emps.length) throw new UserError("No active employee has a pay rate yet. Add employees under Employees, then set their rates under Payroll → Pay rates.");
    const [run] = await tx.insert(R).values({ ...v, createdById: user.id, updatedById: user.id }).returning();
    for (const e of emps) {
      await tx.insert(I).values({
        runId: run.id, employeeId: e.id, vehicle: e.vehicle, dailyRate: e.dailyRate, tripRate: e.tripRate,
        otRate: e.otHourlyRate ?? "0", isMinimumWageEarner: e.isMinimumWageEarner,
      });
    }
    await recalcRun(tx, run.id);
    await audit(tx, user, "CREATE", "payroll_run", run.id, `Created pay run ${formatDate(v.periodStart)} – ${formatDate(v.periodEnd)} (${emps.length} employees)`);
    return run;
  });
}

export async function updateRunSettings(user: Actor, id: string, v: RunInput) {
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(R).where(eq(R.id, id));
    if (!run) throw new UserError("Pay run not found.");
    if (run.status !== "DRAFT") throw new UserError("Reopen the pay run before changing it.");
    const overlap = await tx.select().from(R).where(and(ne(R.id, id), lte(R.periodStart, v.periodEnd), gte(R.periodEnd, v.periodStart)));
    if (overlap.length) throw new UserError(`This period overlaps the pay run for ${formatDate(overlap[0].periodStart)} – ${formatDate(overlap[0].periodEnd)}.`);
    await tx.update(R).set({ ...v, updatedById: user.id }).where(eq(R.id, id));
    await recalcRun(tx, id);
    await audit(tx, user, "UPDATE", "payroll_run", id, `Updated pay run settings (${formatDate(v.periodStart)} – ${formatDate(v.periodEnd)})`, run, v);
  });
}

type ItemInput = z.infer<typeof payrollItemInputSchema>;
export async function saveRunInputs(user: Actor, runId: string, rows: (ItemInput & { itemId: string })[]) {
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(R).where(eq(R.id, runId));
    if (!run) throw new UserError("Pay run not found.");
    if (run.status !== "DRAFT") throw new UserError("This pay run is finalized. Reopen it to make changes.");
    for (const r of rows) {
      await tx.update(I).set({
        daysWorked: String(r.daysWorked), trips: Math.round(r.trips), otHours: String(r.otHours),
        otherTaxable: centsToDb(r.otherTaxable), otherNonTaxable: centsToDb(r.otherNonTaxable), otherDeductions: centsToDb(r.otherDeductions), remarks: r.remarks,
      }).where(and(eq(I.id, r.itemId), eq(I.runId, runId)));
    }
    await recalcRun(tx, runId);
    await audit(tx, user, "UPDATE", "payroll_run", runId, `Updated attendance / trips / overtime for ${rows.length} employee(s)`);
  });
}

/** Add any active employees that are missing from a draft run (e.g. hired after it was created). */
export async function addMissingEmployees(user: Actor, runId: string) {
  return db.transaction(async (tx) => {
    const have = new Set((await tx.select({ e: I.employeeId }).from(I).where(eq(I.runId, runId))).map((x) => x.e));
    const emps = (await tx.select().from(E).where(payable)).filter((e) => !have.has(e.id));
    for (const e of emps) await tx.insert(I).values({ runId, employeeId: e.id, vehicle: e.vehicle, dailyRate: e.dailyRate, tripRate: e.tripRate, otRate: e.otHourlyRate ?? "0", isMinimumWageEarner: e.isMinimumWageEarner });
    await recalcRun(tx, runId);
    if (emps.length) await audit(tx, user, "UPDATE", "payroll_run", runId, `Added ${emps.length} employee(s) to the pay run`);
    return emps.length;
  });
}
export async function removeItem(user: Actor, itemId: string) {
  return db.transaction(async (tx) => {
    const [it] = await tx.select({ i: I, status: R.status, name: E.name }).from(I).innerJoin(R, eq(R.id, I.runId)).innerJoin(E, eq(E.id, I.employeeId)).where(eq(I.id, itemId));
    if (!it) return;
    if (it.status !== "DRAFT") throw new UserError("Reopen the pay run first.");
    await tx.delete(I).where(eq(I.id, itemId));
    await audit(tx, user, "UPDATE", "payroll_run", it.i.runId, `Removed ${it.name} from the pay run`);
  });
}

/**
 * Recalculate every line of a draft run: earnings, month-to-date contributions,
 * withholding tax, 13th month (if included) and loan deductions.
 */
export async function recalcRun(tx: Tx, runId: string) {
  const s = await getSettings();
  const rates = s.payrollRates;
  const [run] = await tx.select().from(R).where(eq(R.id, runId));
  if (!run || run.status !== "DRAFT") return;
  const items = await tx.select().from(I).where(eq(I.runId, runId));
  const month = run.payDate.slice(0, 7), year = run.payDate.slice(0, 4);

  for (const it of items) {
    // month-to-date and year-to-date from OTHER finalized runs (by pay date)
    const [mtdRow] = await tx.select({
      gross: sql<string>`coalesce(sum(${I.basicPay} + ${I.tripPay} + ${I.otPay} + ${I.otherTaxable}),0)`, basic: sql<string>`coalesce(sum(${I.basicPay}),0)`,
      sssEe: sql<string>`coalesce(sum(${I.sssEe}),0)`, sssEr: sql<string>`coalesce(sum(${I.sssEr}),0)`, ec: sql<string>`coalesce(sum(${I.ec}),0)`,
      phicEe: sql<string>`coalesce(sum(${I.phicEe}),0)`, phicEr: sql<string>`coalesce(sum(${I.phicEr}),0)`,
      hdmfEe: sql<string>`coalesce(sum(${I.hdmfEe}),0)`, hdmfEr: sql<string>`coalesce(sum(${I.hdmfEr}),0)`,
    }).from(I).innerJoin(R, eq(R.id, I.runId))
      .where(and(eq(I.employeeId, it.employeeId), eq(R.status, "FINALIZED"), ne(R.id, runId), sql`to_char(${R.payDate},'YYYY-MM') = ${month}`));
    const mtd: MonthToDate = Object.fromEntries(Object.entries(mtdRow).map(([k, v]) => [k, toCents(v)])) as unknown as MonthToDate;
    const [ytd] = await tx.select({ basic: sql<string>`coalesce(sum(${I.basicPay}),0)`, thirteenth: sql<string>`coalesce(sum(${I.thirteenthMonth}),0)` })
      .from(I).innerJoin(R, eq(R.id, I.runId))
      .where(and(eq(I.employeeId, it.employeeId), eq(R.status, "FINALIZED"), ne(R.id, runId), sql`to_char(${R.payDate},'YYYY') = ${year}`));

    const dailyRate = toCents(it.dailyRate);
    const days = Number(it.daysWorked);
    const basicNow = Math.round(days * dailyRate);
    const thirteenth = run.includeThirteenth ? thirteenthMonthDue(toCents(ytd.basic) + basicNow, toCents(ytd.thirteenth)) : 0;
    const otRateFixed = toCents(it.otRate) || null;
    const base = {
      daysWorked: days, dailyRate, trips: it.trips, tripRate: toCents(it.tripRate), otHours: Number(it.otHours), otHourlyRate: otRateFixed,
      otherTaxable: toCents(it.otherTaxable), otherNonTaxable: toCents(it.otherNonTaxable), thirteenthMonth: thirteenth,
      otherDeductions: toCents(it.otherDeductions), isMinimumWageEarner: it.isMinimumWageEarner,
    };
    const ctx = { rates, deductContributions: run.deductContributions, monthToDate: run.deductContributions ? mtd : EMPTY_MTD, ytdThirteenth: toCents(ytd.thirteenth) };
    const before = computeItem({ ...base, loanDeductions: 0 }, ctx);

    // loans: deduct the per-run amount (never more than the balance, or than the pay left)
    await tx.delete(D).where(eq(D.itemId, it.id));
    const loans = await tx.select({
      id: L.id, per: L.deductionPerRun, principal: L.principal,
      paid: sql<string>`coalesce((select sum(d.amount) from payroll_loan_deductions d join payroll_items i on i.id = d.item_id join payroll_runs r on r.id = i.run_id where d.loan_id = "employee_loans"."id" and r.status = 'FINALIZED'), 0)`,
    }).from(L).where(and(eq(L.employeeId, it.employeeId), eq(L.active, true), lte(L.startDate, run.payDate))).orderBy(asc(L.startDate));
    let available = Math.max(0, before.netPay);
    let loanTotal = 0;
    for (const ln of loans) {
      const bal = toCents(ln.principal) - toCents(ln.paid);
      const amt = Math.min(toCents(ln.per), bal, available);
      if (amt <= 0) continue;
      await tx.insert(D).values({ itemId: it.id, loanId: ln.id, amount: centsToDb(amt) });
      available -= amt; loanTotal += amt;
    }
    const r = computeItem({ ...base, loanDeductions: loanTotal }, ctx);
    await tx.update(I).set({
      otRate: centsToDb(otRateFixed ?? r.otRate), basicPay: centsToDb(r.basicPay), tripPay: centsToDb(r.tripPay), otPay: centsToDb(r.otPay),
      thirteenthMonth: centsToDb(thirteenth), gross: centsToDb(r.gross),
      sssEe: centsToDb(r.sssEe), sssEr: centsToDb(r.sssEr), ec: centsToDb(r.ec), phicEe: centsToDb(r.phicEe), phicEr: centsToDb(r.phicEr),
      hdmfEe: centsToDb(r.hdmfEe), hdmfEr: centsToDb(r.hdmfEr), taxableIncome: centsToDb(r.taxableIncome), withholdingTax: centsToDb(r.withholdingTax),
      loanDeductions: centsToDb(loanTotal), netPay: centsToDb(r.netPay),
    }).where(eq(I.id, it.id));
  }
}

export async function recalcRunNow(user: Actor, runId: string) {
  return db.transaction(async (tx) => { await recalcRun(tx, runId); });
}

const PAYROLL_CATEGORIES = { basic: "Base Salary", ot: "Overtime Pay", trip: "Double Trip Pay", thirteenth: "13th Month Pay", er: "Government Contributions (Employer)" };

async function categoryId(tx: Tx, name: string) {
  const [c] = await tx.select().from(schema.expenseCategories).where(eq(schema.expenseCategories.name, name));
  if (c) return c.id;
  const [n] = await tx.insert(schema.expenseCategories).values({ name, sortOrder: 120 }).returning();
  return n.id;
}

/** Lock the run and post its cost (gross pay + employer contributions) to Expenses, per vehicle. */
export async function finalizeRun(user: Actor, runId: string) {
  return db.transaction(async (tx) => {
    await recalcRun(tx, runId);
    const [run] = await tx.select().from(R).where(eq(R.id, runId));
    if (!run) throw new UserError("Pay run not found.");
    if (run.status !== "DRAFT") throw new UserError("This pay run is already finalized.");
    const items = await tx.select().from(I).where(eq(I.runId, runId));
    if (!items.some((i) => toCents(i.gross) > 0)) throw new UserError("Nothing to pay — enter days worked, trips or overtime first.");
    const neg = items.find((i) => toCents(i.netPay) < 0);
    if (neg) throw new UserError("At least one employee has a negative net pay. Reduce the other deductions before finalizing.");

    const label = `${formatDate(run.periodStart)} – ${formatDate(run.periodEnd)}`;
    const groups = new Map<string, Record<keyof typeof PAYROLL_CATEGORIES, Cents>>();
    for (const i of items) {
      const g = groups.get(i.vehicle) ?? { basic: 0, ot: 0, trip: 0, thirteenth: 0, er: 0 };
      g.basic += toCents(i.basicPay) + toCents(i.otherTaxable) + toCents(i.otherNonTaxable);
      g.ot += toCents(i.otPay); g.trip += toCents(i.tripPay); g.thirteenth += toCents(i.thirteenthMonth);
      g.er += toCents(i.sssEr) + toCents(i.ec) + toCents(i.phicEr) + toCents(i.hdmfEr);
      groups.set(i.vehicle, g);
    }
    const desc = { basic: "Payroll – salaries", ot: "Payroll – overtime", trip: "Payroll – trip pay", thirteenth: "Payroll – 13th month pay", er: "Payroll – employer SSS/EC, PhilHealth, Pag-IBIG" };
    let posted = 0;
    for (const [vehicle, g] of groups) {
      for (const k of Object.keys(PAYROLL_CATEGORIES) as (keyof typeof PAYROLL_CATEGORIES)[]) {
        if (g[k] <= 0) continue;
        await tx.insert(schema.expenses).values({
          date: run.payDate, description: `${desc[k]} (${label})`, vehicle: vehicle as never, categoryId: await categoryId(tx, PAYROLL_CATEGORIES[k]),
          originalCategory: "Payroll", amount: centsToDb(g[k]), paymentMethod: "Payroll", referenceNo: `PR-${run.payDate}`,
          remarks: "Posted automatically from Payroll. Reopen the pay run to change it.", importRef: `payroll:${runId}`, createdById: user.id, updatedById: user.id,
        });
        posted += g[k];
      }
    }
    await tx.update(R).set({ status: "FINALIZED", finalizedAt: new Date(), finalizedById: user.id, updatedById: user.id }).where(eq(R.id, runId));
    await audit(tx, user, "UPDATE", "payroll_run", runId, `Finalized pay run ${label}; posted ${peso(posted)} to Expenses`);
    return posted;
  });
}

/** Unlock a finalized run: removes the expenses it posted. */
export async function reopenRun(user: Actor, runId: string) {
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(R).where(eq(R.id, runId));
    if (!run || run.status !== "FINALIZED") throw new UserError("Only a finalized pay run can be reopened.");
    const later = await tx.select().from(R).where(and(eq(R.status, "FINALIZED"), ne(R.id, runId), sql`to_char(${R.payDate},'YYYY-MM') = ${run.payDate.slice(0, 7)}`, sql`${R.payDate} > ${run.payDate}`));
    if (later.length) throw new UserError(`A later pay run in the same month (${formatDate(later[0].payDate)}) is finalized and its contributions depend on this one. Reopen that one first.`);
    const removed = await tx.delete(schema.expenses).where(eq(schema.expenses.importRef, `payroll:${runId}`)).returning();
    await tx.update(R).set({ status: "DRAFT", finalizedAt: null, finalizedById: null, updatedById: user.id }).where(eq(R.id, runId));
    await audit(tx, user, "UPDATE", "payroll_run", runId, `Reopened pay run ${formatDate(run.periodStart)} – ${formatDate(run.periodEnd)}; removed ${removed.length} posted expense(s)`);
  });
}

export async function deleteRun(user: Actor, runId: string) {
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(R).where(eq(R.id, runId));
    if (!run) return;
    if (run.status !== "DRAFT") throw new UserError("Reopen the pay run before deleting it.");
    await tx.delete(R).where(eq(R.id, runId));
    await audit(tx, user, "DELETE", "payroll_run", runId, `Deleted draft pay run ${formatDate(run.periodStart)} – ${formatDate(run.periodEnd)}`, run);
  });
}

// ================================================================== Summaries
/** Finalized items with employee details, filtered by pay-date range. */
export async function finalizedItems(from: string, to: string) {
  const rows = await db.select({ item: I, run: R, emp: E }).from(I).innerJoin(R, eq(R.id, I.runId)).innerJoin(E, eq(E.id, I.employeeId))
    .where(and(eq(R.status, "FINALIZED"), gte(R.payDate, from), lte(R.payDate, to))).orderBy(asc(R.payDate), asc(E.name));
  return rows.map(({ item, run, emp }) => ({
    employeeId: item.employeeId, vehicle: item.vehicle, runId: run.id,
    daysWorked: Number(item.daysWorked), trips: item.trips, otHours: Number(item.otHours),
    dailyRate: toCents(item.dailyRate), tripRate: toCents(item.tripRate), otRate: toCents(item.otRate),
    basicPay: toCents(item.basicPay), tripPay: toCents(item.tripPay), otPay: toCents(item.otPay),
    otherTaxable: toCents(item.otherTaxable), otherNonTaxable: toCents(item.otherNonTaxable), thirteenthMonth: toCents(item.thirteenthMonth),
    gross: toCents(item.gross), sssEe: toCents(item.sssEe), sssEr: toCents(item.sssEr), ec: toCents(item.ec),
    phicEe: toCents(item.phicEe), phicEr: toCents(item.phicEr), hdmfEe: toCents(item.hdmfEe), hdmfEr: toCents(item.hdmfEr),
    taxableIncome: toCents(item.taxableIncome), withholdingTax: toCents(item.withholdingTax),
    loanDeductions: toCents(item.loanDeductions), otherDeductions: toCents(item.otherDeductions), netPay: toCents(item.netPay),
    payDate: run.payDate, periodStart: run.periodStart, periodEnd: run.periodEnd,
    name: emp.name, employeeNo: emp.employeeNo, position: emp.position, sssNo: emp.sssNo, philhealthNo: emp.philhealthNo, pagibigNo: emp.pagibigNo, tin: emp.tin,
  }));
}
export type FinalizedItem = Awaited<ReturnType<typeof finalizedItems>>[number];

/** Monthly remittance summary per employee and per agency (finalized runs, by pay date). */
export async function remittances(month: string) {
  const from = `${month}-01`;
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const items = await finalizedItems(from, to);
  const by = new Map<string, Record<string, number | string | null>>();
  for (const i of items) {
    const r = by.get(String(i.employeeId)) ?? { name: i.name, sssNo: i.sssNo, philhealthNo: i.philhealthNo, pagibigNo: i.pagibigNo, tin: i.tin, gross: 0, sssEe: 0, sssEr: 0, ec: 0, phicEe: 0, phicEr: 0, hdmfEe: 0, hdmfEr: 0, tax: 0 };
    for (const [k, src] of [["gross", "gross"], ["sssEe", "sssEe"], ["sssEr", "sssEr"], ["ec", "ec"], ["phicEe", "phicEe"], ["phicEr", "phicEr"], ["hdmfEe", "hdmfEe"], ["hdmfEr", "hdmfEr"], ["tax", "withholdingTax"]] as const) r[k] = Number(r[k]) + Number(i[src]);
    by.set(String(i.employeeId), r);
  }
  const rows = [...by.values()];
  const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k]), 0);
  const totals = { gross: sum("gross"), sssEe: sum("sssEe"), sssEr: sum("sssEr"), ec: sum("ec"), phicEe: sum("phicEe"), phicEr: sum("phicEr"), hdmfEe: sum("hdmfEe"), hdmfEr: sum("hdmfEr"), tax: sum("tax") };
  return {
    month, rows, totals,
    agencies: [
      { agency: "SSS (incl. EC)", employee: totals.sssEe, employer: totals.sssEr + totals.ec, total: totals.sssEe + totals.sssEr + totals.ec, form: "SSS R-5 / PRN via My.SSS" },
      { agency: "PhilHealth", employee: totals.phicEe, employer: totals.phicEr, total: totals.phicEe + totals.phicEr, form: "PhilHealth EPRS / RF-1" },
      { agency: "Pag-IBIG (HDMF)", employee: totals.hdmfEe, employer: totals.hdmfEr, total: totals.hdmfEe + totals.hdmfEr, form: "Pag-IBIG MCRF via eSRS" },
      { agency: "BIR withholding tax", employee: totals.tax, employer: 0, total: totals.tax, form: "BIR 1601-C" },
    ],
  };
}

/** 13th-month pay and year-end (BIR 2316) figures per employee. */
export async function yearEnd(year: number) {
  const s = await getSettings();
  const items = await finalizedItems(`${year}-01-01`, `${year}-12-31`);
  const emps = await listEmployees();
  return emps.map((e) => {
    const mine = items.filter((i) => i.employeeId === e.id);
    const sum = (k: keyof FinalizedItem) => mine.reduce((a, i) => a + Number(i[k] ?? 0), 0);
    const basic = sum("basicPay"), thirteenth = sum("thirteenthMonth");
    const ee = sum("sssEe") + sum("phicEe") + sum("hdmfEe");
    const a = annualize({ gross: sum("gross"), nonTaxable: sum("otherNonTaxable"), thirteenth, eeContrib: ee, withheld: sum("withholdingTax"), isMinimumWageEarner: e.isMinimumWageEarner }, s.payrollRates);
    return {
      employeeId: e.id, name: e.name, tin: e.tin, active: e.active, isMinimumWageEarner: e.isMinimumWageEarner, runs: mine.length,
      basic, thirteenthDue: Math.round(basic / 12), thirteenthPaid: thirteenth, thirteenthBalance: Math.max(0, Math.round(basic / 12) - thirteenth),
      gross: sum("gross"), eeContrib: ee, ...a,
    };
  }).filter((r) => r.runs > 0 || r.active);
}

export async function payrollYears(): Promise<number[]> {
  const rows = await db.execute<{ y: number }>(sql`select distinct extract(year from pay_date)::int as y from payroll_runs order by 1 desc`);
  return rows.rows.map((r) => Number(r.y));
}
