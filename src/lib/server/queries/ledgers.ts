import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, toCentsOrNull, type Cents } from "@/lib/money";
import { todayISO } from "@/lib/dates";
import {
  bankRunningBalances, bankBalanceAsOf, budgetLedger, budgetTotals, vatStatus, vatVariance, vatAlert,
  odometerAnalysis, mileageSummary,
} from "@/lib/finance";
import { getSettings } from "../settings";
import { viewFilter, VEHICLES } from "./common";

// ---------------------------------------------------------------- Bank ledger
const bt = schema.bankTransactions;
const ba = schema.bankAccounts;

export async function getDefaultBankAccount() {
  const s = await getSettings();
  const all = await db.select().from(ba).orderBy(asc(ba.createdAt));
  const isDemo = (n: string) => n.startsWith("[DEMO]");
  return all.find((a) => a.active && (s.dataView === "demo" ? isDemo(a.name) : !isDemo(a.name))) ?? null;
}

export async function getBankAccount(id?: string) {
  if (!id) return getDefaultBankAccount();
  const [a] = await db.select().from(ba).where(eq(ba.id, id));
  return a ?? null;
}

export async function bankLedger(accountId: string) {
  const [acct] = await db.select().from(ba).where(eq(ba.id, accountId));
  if (!acct) return null;
  const rows = await db.select({
    id: bt.id, date: bt.date, sequence: bt.sequence, createdAt: bt.createdAt, checkAmount: bt.checkAmount, cashOut: bt.cashOut, cashIn: bt.cashIn,
    affectsBalance: bt.affectsBalance, description: bt.description, referenceNo: bt.referenceNo, remarks: bt.remarks,
    cleared: bt.cleared, clearedDate: bt.clearedDate, cashInId: bt.cashInId, source: bt.source,
    linkedPeriod: schema.cashIns.billingPeriod,
  }).from(bt).leftJoin(schema.cashIns, eq(schema.cashIns.id, bt.cashInId))
    .where(and(eq(bt.bankAccountId, accountId), await viewFilter(bt.source)));
  const opening = toCents(acct.openingBalance);
  const ledger = bankRunningBalances(opening, rows.map((r) => ({
    ...r, createdAt: r.createdAt.toISOString(), cashIn: toCents(r.cashIn), cashOut: toCents(r.cashOut), checkAmount: toCentsOrNull(r.checkAmount),
  })));
  const current = ledger.length ? ledger[ledger.length - 1].balance : opening;
  return {
    account: acct, opening, ledger, current,
    totalIn: ledger.filter((r) => r.affectsBalance).reduce((a, r) => a + r.cashIn, 0),
    totalOut: ledger.filter((r) => r.affectsBalance).reduce((a, r) => a + r.cashOut, 0),
  };
}

/** Reconciliation: system balance vs. each entered bank-statement balance. */
export async function reconciliation(accountId: string) {
  const l = await bankLedger(accountId);
  if (!l) return null;
  const checks = await db.select().from(schema.bankStatementBalances).where(eq(schema.bankStatementBalances.bankAccountId, accountId)).orderBy(asc(schema.bankStatementBalances.date));
  const rows = l.ledger;
  const points = checks.map((c) => {
    const system = bankBalanceAsOf(l.opening, rows, c.date);
    const cleared = l.opening + rows.filter((r) => r.cleared && r.affectsBalance && (r.clearedDate ?? r.date) <= c.date).reduce((a, r) => a + r.cashIn - r.cashOut, 0);
    const statement = toCents(c.balance);
    return { ...c, statement, system, cleared, variance: statement - system, clearedVariance: statement - cleared };
  });
  const uncleared = rows.filter((r) => !r.cleared && r.affectsBalance && (r.cashIn || r.cashOut));
  return { ...l, points, uncleared };
}

// ---------------------------------------------------------------- Budget
const be = schema.budgetEntries;

export async function budgetData() {
  const s = await getSettings();
  const rows = await db.select().from(be).where(await viewFilter(be.source));
  const mapped = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), amount: toCents(r.amount), statedBalance: toCentsOrNull(r.statedBalance) }));
  const beginning = s.dataView === "demo" ? 0 : s.budgetBeginningBalance;
  return { beginning, beginningDate: s.budgetBeginningDate, ledger: budgetLedger(beginning, mapped), totals: budgetTotals(beginning, mapped) };
}

// ---------------------------------------------------------------- VAT
const vp = schema.vatPayments;

export async function vatData(year?: number) {
  const s = await getSettings();
  const today = todayISO();
  const rows = await db.select().from(vp).where(and(await viewFilter(vp.source), year ? eq(vp.year, year) : undefined)).orderBy(asc(vp.year), asc(vp.quarter));
  let running = 0;
  let prevYear = -1;
  const out = rows.map((r) => {
    if (r.year !== prevYear) { running = 0; prevYear = r.year; }
    const payable = toCentsOrNull(r.payable), remitted = toCentsOrNull(r.remitted);
    running += remitted ?? 0;
    const status = vatStatus(payable, remitted);
    return { ...r, payable, remitted, runningRemitted: running, variance: vatVariance(payable, remitted), status, alert: vatAlert(status, r.dueDate, today, s.vatReminderDays) };
  });
  const totals = {
    payable: out.reduce((a, r) => a + (r.payable ?? 0), 0),
    remitted: out.reduce((a, r) => a + (r.remitted ?? 0), 0),
  };
  return { rows: out, totals: { ...totals, variance: totals.payable - totals.remitted } };
}

// ---------------------------------------------------------------- Accounting fees
const af = schema.accountingFees;

export async function feeData(year?: number) {
  const rows = await db.select().from(af).where(and(await viewFilter(af.source), year ? eq(af.year, year) : undefined)).orderBy(asc(af.year), asc(af.month));
  const mapped = rows.map((r) => {
    const fee = toCentsOrNull(r.feeAmount);
    return { ...r, feeAmount: fee, quarter: Math.floor((r.month - 1) / 3) + 1, status: r.paid ? "Paid" : fee === null ? "Awaiting confirmation" : "Unpaid" };
  });
  const quarters = [1, 2, 3, 4].map((q) => {
    const qs = mapped.filter((r) => r.quarter === q);
    return {
      quarter: q,
      total: qs.reduce((a, r) => a + (r.feeAmount ?? 0), 0),
      paid: qs.filter((r) => r.paid).reduce((a, r) => a + (r.feeAmount ?? 0), 0),
      monthsPaid: qs.filter((r) => r.paid).length,
      monthsOutstanding: qs.filter((r) => !r.paid && r.feeAmount !== null).length,
    };
  });
  const total = quarters.reduce((a, q) => a + q.total, 0);
  const paid = quarters.reduce((a, q) => a + q.paid, 0);
  return { rows: mapped, quarters, total, paid, unpaid: total - paid };
}

// ---------------------------------------------------------------- Odometer
const od = schema.odometerReadings;

export async function odometerData() {
  const s = await getSettings();
  const rows = await db.select().from(od).where(await viewFilter(od.source));
  return VEHICLES.map((v) => {
    const analysed = odometerAnalysis(rows.filter((r) => r.vehicle === v).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })), s.odometerLargeJumpKm);
    return { vehicle: v, rows: analysed, summary: mileageSummary(analysed) };
  });
}

/** Fuel expenses for a vehicle that have no odometer reading on that date (possible missing readings). */
export async function fuelWithoutOdometer() {
  const e = schema.expenses;
  const c = schema.expenseCategories;
  const rows = await db.select({ vehicle: e.vehicle, date: e.date, description: e.description, amount: e.amount })
    .from(e).innerJoin(c, eq(c.id, e.categoryId))
    .where(and(
      eq(c.name, "Fuel"), sql`${e.vehicle} <> 'SHARED'`, sql`${e.odometer} is null`, await viewFilter(e.source),
      sql`${e.date} >= coalesce((select min(o.date) from odometer_readings o where o.vehicle = ${e.vehicle}), '9999-12-31')`,
      sql`not exists (select 1 from odometer_readings o where o.vehicle = ${e.vehicle} and o.date = ${e.date} and o.reading is not null)`,
    ))
    .orderBy(sql`${e.date} desc`).limit(200);
  return rows.map((r) => ({ ...r, amount: toCents(r.amount) as Cents }));
}
