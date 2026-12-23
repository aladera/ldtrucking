// Write operations (business rules + audit trail). Server actions and the importer
// call these; every change runs in a transaction together with its audit entry.
import { and, desc, eq, lte, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db, schema, type Tx } from "@/db";
import { centsToDb, type Cents } from "@/lib/money";
import { defaultExpectedCollectionDate } from "@/lib/finance";
import { audit, changedFields } from "./audit";
import { UserError, FieldError } from "./action";
import { getSettings } from "./settings";
import type { CurrentUser } from "./auth";
import type { z } from "zod";
import type {
  expenseSchema, cashInSchema, bankTxSchema, budgetEntrySchema, vatSchema, feeSchema, odometerSchema, bankAccountSchema, statementSchema,
} from "@/lib/validation";
import { findCashInDuplicates } from "./queries/cashin";
import { formatDate } from "@/lib/dates";
import { peso } from "@/lib/money";

type Actor = Pick<CurrentUser, "id" | "name">;
const m = (c: Cents | null | undefined) => (c === null || c === undefined ? null : centsToDb(c));

// ------------------------------------------------------------------ generic helpers
async function getById(tx: Tx, table: PgTable & { id: never }, id: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = table as any;
  const [row] = await tx.select().from(t).where(eq(t.id, id));
  if (!row) throw new UserError("This record no longer exists (it may have been deleted by someone else).");
  return row as Record<string, unknown>;
}

async function insertAudited(user: Actor, tx: Tx, table: PgTable, entity: string, values: Record<string, unknown>, summary: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (await tx.insert(table as any).values({ ...values, createdById: user.id, updatedById: user.id }).returning()) as unknown as Record<string, unknown>[];
  const row = rows[0];
  await audit(tx, user, "CREATE", entity, (row as { id: string }).id, summary, undefined, row);
  return row as Record<string, unknown> & { id: string };
}

async function updateAudited(user: Actor, tx: Tx, table: PgTable, entity: string, id: string, values: Record<string, unknown>, summary: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = table as any;
  const before = await getById(tx, t, id);
  const [after] = await tx.update(t).set({ ...values, updatedById: user.id }).where(eq(t.id, id)).returning();
  const fields = changedFields(before, after);
  await audit(tx, user, "UPDATE", entity, id, `${summary}${fields.length ? ` (changed: ${fields.join(", ")})` : " (no changes)"}`, before, after);
  return after as Record<string, unknown> & { id: string };
}

async function deleteAudited(user: Actor, tx: Tx, table: PgTable, entity: string, id: string, summary: (row: Record<string, unknown>) => string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = table as any;
  const before = await getById(tx, t, id);
  await tx.delete(t).where(eq(t.id, id));
  await audit(tx, user, "DELETE", entity, id, summary(before), before, undefined);
  return before;
}

async function deleteAttachmentsFor(tx: Tx, entityType: string, entityId: string) {
  const rows = await tx.delete(schema.attachments).where(and(eq(schema.attachments.entityType, entityType), eq(schema.attachments.entityId, entityId))).returning();
  return rows.map((r) => r.storageKey);
}

// ------------------------------------------------------------------ Expenses
type ExpenseInput = z.infer<typeof expenseSchema>;
const expenseValues = ({ confirmOdometer: _c, ...v }: ExpenseInput) => ({ ...v, amount: centsToDb(v.amount), liters: v.liters === null ? null : v.liters.toFixed(2) });

/** An odometer reading entered on a fuel expense feeds the Odometer Log automatically. */
async function syncExpenseOdometer(tx: Tx, expenseId: string, v: { vehicle: string; date: string; odometer: number | null }, source: "MANUAL" | "IMPORT" | "DEMO") {
  const ref = `exp:${expenseId}`;
  const od = schema.odometerReadings;
  const [existing] = await tx.select().from(od).where(eq(od.importRef, ref));
  if (v.odometer === null || v.vehicle === "SHARED") {
    if (existing) await tx.delete(od).where(eq(od.id, existing.id));
    return;
  }
  if (existing) await tx.update(od).set({ vehicle: v.vehicle as never, date: v.date, reading: v.odometer }).where(eq(od.id, existing.id));
  else await tx.insert(od).values({ vehicle: v.vehicle as never, date: v.date, reading: v.odometer, importRef: ref, notes: "From fuel expense", source });
}

/** Highest odometer reading of a truck on or before a date, leaving out the one this expense created. */
export async function previousReading(vehicle: string, date: string, expenseId?: string) {
  const od = schema.odometerReadings;
  const [r] = await db.select({ reading: od.reading, date: od.date }).from(od)
    .where(and(eq(od.vehicle, vehicle as never), lte(od.date, date), sql`${od.reading} is not null`, expenseId ? sql`coalesce(${od.importRef}, '') <> ${`exp:${expenseId}`}` : sql`true`))
    .orderBy(desc(od.reading)).limit(1);
  return r ? { reading: r.reading as number, date: r.date } : null;
}

/**
 * Fuel bought for a truck needs the odometer reading and liters (new expenses), and a reading lower
 * than the previous one must be confirmed — the same checks the Vehicles page relies on.
 */
async function checkFuelDetails(v: ExpenseInput, expenseId?: string) {
  if (v.vehicle === "SHARED") return;
  const [cat] = await db.select({ name: schema.expenseCategories.name }).from(schema.expenseCategories).where(eq(schema.expenseCategories.id, v.categoryId));
  if (cat?.name !== "Fuel") return;
  const errs: Record<string, string> = {};
  if (!expenseId && v.odometer === null) errs.odometer = "Enter the odometer reading for this fuel-up";
  if (!expenseId && v.liters === null) errs.liters = "Enter the liters bought";
  if (v.odometer !== null && !v.confirmOdometer) {
    const prev = await previousReading(v.vehicle, v.date, expenseId);
    if (prev && v.odometer < prev.reading) errs.odometer = `Lower than the previous reading (${prev.reading.toLocaleString()} km on ${formatDate(prev.date)}). Check the number, or tick “Reading is correct” below.`;
  }
  if (Object.keys(errs).length) throw new FieldError(errs, errs.odometer?.startsWith("Lower") ? "The odometer reading looks lower than before." : "Please add the fuel details.");
}

export async function createExpense(user: Actor, v: ExpenseInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  if (source === "MANUAL") await checkFuelDetails(v);
  return db.transaction(async (tx) => {
    const row = await insertAudited(user, tx, schema.expenses, "expense", { ...expenseValues(v), source }, `Added expense ${peso(v.amount)} — ${v.description} (${formatDate(v.date)})`);
    await syncExpenseOdometer(tx, row.id, v, source);
    return row;
  });
}
export async function updateExpense(user: Actor, id: string, v: ExpenseInput) {
  await checkFuelDetails(v, id);
  return db.transaction(async (tx) => {
    const row = await updateAudited(user, tx, schema.expenses, "expense", id, expenseValues(v), `Updated expense ${v.description}`);
    await syncExpenseOdometer(tx, id, v, row.source as "MANUAL");
    return row;
  });
}
export async function deleteExpense(user: Actor, id: string) {
  return db.transaction(async (tx) => {
    const before = await deleteAudited(user, tx, schema.expenses, "expense", id, (r) => `Deleted expense ${r.description} (₱${r.amount}, ${r.date})`);
    await tx.delete(schema.odometerReadings).where(eq(schema.odometerReadings.importRef, `exp:${id}`));
    const keys = await deleteAttachmentsFor(tx, "expense", id);
    return { before, attachmentKeys: keys };
  });
}

// ------------------------------------------------------------------ Cash In
type CashInInput = z.infer<typeof cashInSchema>;

export class DuplicateError extends Error {
  constructor(public matches: { id: string; label: string }[]) { super("Possible duplicate"); }
}

async function cashInValues(v: CashInInput) {
  const s = await getSettings();
  const tax = v.taxAmount ?? 0;
  let gross = v.grossAmount ?? 0, net = v.netAmount ?? 0;
  if (!net && gross) net = gross - tax;
  if (!gross && net) gross = net + tax;
  const { confirmDuplicate: _c, ...rest } = v;
  void _c;
  return {
    ...rest,
    grossAmount: centsToDb(gross), taxAmount: centsToDb(tax), netAmount: centsToDb(net), billedAmount: m(v.billedAmount),
    expectedCollectionDate: v.expectedCollectionDate ?? defaultExpectedCollectionDate(v.periodEnd, s.collectionTermDays),
    excludedReason: v.excluded ? v.excludedReason : null,
  };
}

async function checkCashInDuplicates(v: CashInInput, id?: string) {
  if (v.confirmDuplicate) return;
  const net = v.netAmount ?? (v.grossAmount ? v.grossAmount - (v.taxAmount ?? 0) : 0);
  const dups = await findCashInDuplicates({ id, referenceNo: v.referenceNo, billingPeriod: v.billingPeriod, client: v.client, netAmount: net, date: v.date });
  if (dups.length) throw new DuplicateError(dups.map((d) => ({ id: d.id, label: `${d.billingPeriod ?? "—"} · ${d.client} · ${peso(d.netAmount)} · ${formatDate(d.date)}${d.referenceNo ? ` · Ref ${d.referenceNo}` : ""}` })));
}

export async function createCashIn(user: Actor, v: CashInInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  await checkCashInDuplicates(v);
  const vals = await cashInValues(v);
  return db.transaction((tx) => insertAudited(user, tx, schema.cashIns, "cash_in", { ...vals, source }, `Recorded collection ${v.billingPeriod ?? ""} ${v.client} ${peso(Number(vals.netAmount) * 100)}`.trim()));
}
export async function updateCashIn(user: Actor, id: string, v: CashInInput) {
  await checkCashInDuplicates(v, id);
  const vals = await cashInValues(v);
  return db.transaction(async (tx) => {
    const row = await updateAudited(user, tx, schema.cashIns, "cash_in", id, vals, `Updated collection ${v.billingPeriod ?? v.client}`);
    // keep a linked deposit's date in step with the collection's deposit date
    if (vals.depositDate) await tx.update(schema.bankTransactions).set({ date: vals.depositDate }).where(eq(schema.bankTransactions.cashInId, id));
    return row;
  });
}
export async function deleteCashIn(user: Actor, id: string) {
  return db.transaction(async (tx) => {
    const [dep] = await tx.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.cashInId, id));
    if (dep) throw new UserError("This collection has a bank deposit recorded. Delete or unlink the deposit in Bank Cash Flow first.");
    const before = await deleteAudited(user, tx, schema.cashIns, "cash_in", id, (r) => `Deleted collection ${r.billingPeriod ?? ""} ${r.client} (₱${r.netAmount})`);
    return { before, attachmentKeys: await deleteAttachmentsFor(tx, "cash_in", id) };
  });
}

/**
 * Record the actual bank deposit of a collection. This is the ONLY way a collection
 * reaches the bank balance, and the unique link guarantees it can happen only once.
 */
export async function recordDeposit(user: Actor, cashInId: string, input: { bankAccountId: string; date: string; amount?: Cents | null; referenceNo?: string | null }) {
  return db.transaction(async (tx) => {
    const ci = await getById(tx, schema.cashIns as never, cashInId) as typeof schema.cashIns.$inferSelect;
    if (ci.excluded) throw new UserError("This collection is excluded from totals. Resolve the flag before depositing it.");
    const [existing] = await tx.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.cashInId, cashInId));
    if (existing) throw new UserError(`This collection was already deposited on ${formatDate(existing.date)}. It cannot be deposited twice.`);
    const amount = input.amount ?? Math.round(Number(ci.netAmount) * 100);
    if (amount <= 0) throw new UserError("Nothing has been collected yet, so there is nothing to deposit.");
    const seq = await nextSequence(tx, input.bankAccountId, input.date);
    const tx1 = await insertAudited(user, tx, schema.bankTransactions, "bank_tx", {
      bankAccountId: input.bankAccountId, date: input.date, sequence: seq, checkAmount: ci.netAmount, cashIn: centsToDb(amount), cashOut: "0",
      affectsBalance: true, description: `Deposit — ${ci.billingPeriod ? `billing ${ci.billingPeriod}` : ci.client}`, referenceNo: input.referenceNo ?? ci.referenceNo,
      cashInId, source: ci.source,
    }, `Recorded deposit of ${peso(amount)} for collection ${ci.billingPeriod ?? ci.client}`);
    await tx.update(schema.cashIns).set({ depositDate: input.date, bankAccountId: input.bankAccountId }).where(eq(schema.cashIns.id, cashInId));
    return tx1;
  });
}

// ------------------------------------------------------------------ Bank
type BankTxInput = z.infer<typeof bankTxSchema>;

async function nextSequence(tx: Tx, accountId: string, date: string) {
  const [r] = await tx.select({ s: sql<number>`coalesce(max(${schema.bankTransactions.sequence}), 0)::int` }).from(schema.bankTransactions)
    .where(and(eq(schema.bankTransactions.bankAccountId, accountId), eq(schema.bankTransactions.date, date)));
  return (r?.s ?? 0) + 1;
}

const bankValues = (v: BankTxInput) => ({
  ...v, checkAmount: m(v.checkAmount), cashOut: centsToDb(v.cashOut ?? 0), cashIn: centsToDb(v.cashIn ?? 0),
  clearedDate: v.cleared ? v.clearedDate ?? v.date : null, cashInId: v.cashInId || null,
});

async function assertCashInLinkable(tx: Tx, cashInId: string | null, selfId?: string) {
  if (!cashInId) return;
  const [other] = await tx.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.cashInId, cashInId));
  if (other && other.id !== selfId) throw new UserError("That collection is already linked to another deposit. A collection can only be deposited once.");
}

export async function createBankTx(user: Actor, v: BankTxInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  return db.transaction(async (tx) => {
    await assertCashInLinkable(tx, v.cashInId);
    const seq = await nextSequence(tx, v.bankAccountId, v.date);
    return insertAudited(user, tx, schema.bankTransactions, "bank_tx", { ...bankValues(v), sequence: seq, source }, `Added bank transaction ${v.description} (${formatDate(v.date)})`);
  });
}
export async function updateBankTx(user: Actor, id: string, v: BankTxInput) {
  return db.transaction(async (tx) => {
    await assertCashInLinkable(tx, v.cashInId, id);
    const before = await getById(tx, schema.bankTransactions as never, id);
    const vals: Record<string, unknown> = bankValues(v);
    if (before.date !== v.date || before.bankAccountId !== v.bankAccountId) vals.sequence = await nextSequence(tx, v.bankAccountId, v.date);
    return updateAudited(user, tx, schema.bankTransactions, "bank_tx", id, vals, `Updated bank transaction ${v.description}`);
  });
}
export async function deleteBankTx(user: Actor, id: string) {
  return db.transaction(async (tx) => {
    const before = await deleteAudited(user, tx, schema.bankTransactions, "bank_tx", id, (r) => `Deleted bank transaction ${r.description} (${r.date})`);
    if (before.cashInId) await tx.update(schema.cashIns).set({ depositDate: null }).where(eq(schema.cashIns.id, String(before.cashInId)));
    return before;
  });
}
/** Move a transaction up/down within its date (chronological order inside a day). */
export async function moveBankTx(user: Actor, id: string, direction: "up" | "down") {
  return db.transaction(async (tx) => {
    const row = await getById(tx, schema.bankTransactions as never, id) as typeof schema.bankTransactions.$inferSelect;
    const same = await tx.select().from(schema.bankTransactions)
      .where(and(eq(schema.bankTransactions.bankAccountId, row.bankAccountId), eq(schema.bankTransactions.date, row.date)))
      .orderBy(schema.bankTransactions.sequence, schema.bankTransactions.createdAt);
    const i = same.findIndex((r) => r.id === id), j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= same.length) return;
    [same[i], same[j]] = [same[j], same[i]];
    for (let k = 0; k < same.length; k++) await tx.update(schema.bankTransactions).set({ sequence: k + 1 }).where(eq(schema.bankTransactions.id, same[k].id));
    await audit(tx, user, "UPDATE", "bank_tx", id, `Reordered bank transaction ${row.description} (${direction})`);
  });
}
export async function setCleared(user: Actor, id: string, cleared: boolean) {
  return db.transaction((tx) => updateAudited(user, tx, schema.bankTransactions, "bank_tx", id, { cleared, clearedDate: cleared ? sql`coalesce(cleared_date, date)` : null }, cleared ? "Marked cleared" : "Marked uncleared"));
}

type BankAccountInput = z.infer<typeof bankAccountSchema>;
export async function saveBankAccount(user: Actor, id: string | null, v: BankAccountInput) {
  const vals = { ...v, openingBalance: centsToDb(v.openingBalance) };
  return db.transaction(async (tx) => {
    if (id) {
      const before = await getById(tx, schema.bankAccounts as never, id);
      const [after] = await tx.update(schema.bankAccounts).set(vals).where(eq(schema.bankAccounts.id, id)).returning();
      await audit(tx, user, "UPDATE", "bank_account", id, `Updated bank account ${v.name} (beginning balance ${peso(v.openingBalance)})`, before, after);
      return after;
    }
    const [row] = await tx.insert(schema.bankAccounts).values(vals).returning();
    await audit(tx, user, "CREATE", "bank_account", row.id, `Added bank account ${v.name}`, undefined, row);
    return row;
  });
}

type StatementInput = z.infer<typeof statementSchema>;
export async function saveStatementBalance(user: Actor, v: StatementInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(schema.bankStatementBalances).values({ ...v, balance: centsToDb(v.balance) })
      .onConflictDoUpdate({ target: [schema.bankStatementBalances.bankAccountId, schema.bankStatementBalances.date], set: { balance: centsToDb(v.balance), notes: v.notes } }).returning();
    await audit(tx, user, "CREATE", "bank_statement", row.id, `Statement balance ${peso(v.balance)} as of ${formatDate(v.date)}`, undefined, row);
    return row;
  });
}
export async function deleteStatementBalance(user: Actor, id: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(schema.bankStatementBalances).where(eq(schema.bankStatementBalances.id, id)).returning();
    if (row) await audit(tx, user, "DELETE", "bank_statement", id, `Removed statement balance for ${row.date}`, row);
  });
}

// ------------------------------------------------------------------ Budget
type BudgetInput = z.infer<typeof budgetEntrySchema>;
const budgetValues = (v: BudgetInput) => ({ ...v, amount: centsToDb(v.amount), statedBalance: m(v.statedBalance) });

export async function createBudgetEntry(user: Actor, v: BudgetInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  return db.transaction(async (tx) => {
    const [r] = await tx.select({ s: sql<number>`coalesce(max(${schema.budgetEntries.sequence}),0)::int` }).from(schema.budgetEntries).where(eq(schema.budgetEntries.date, v.date));
    return insertAudited(user, tx, schema.budgetEntries, "budget", { ...budgetValues(v), sequence: (r?.s ?? 0) + 1, source }, `Added budget ${v.type.toLowerCase().replace("_", " ")} ${peso(v.amount)} (${formatDate(v.date)})`);
  });
}
export const updateBudgetEntry = (user: Actor, id: string, v: BudgetInput) =>
  db.transaction((tx) => updateAudited(user, tx, schema.budgetEntries, "budget", id, budgetValues(v), `Updated budget entry ${formatDate(v.date)}`));
export const deleteBudgetEntry = (user: Actor, id: string) =>
  db.transaction((tx) => deleteAudited(user, tx, schema.budgetEntries, "budget", id, (r) => `Deleted budget entry ${r.type} ₱${r.amount} (${r.date})`));

// ------------------------------------------------------------------ VAT / Fees / Odometer
type VatInput = z.infer<typeof vatSchema>;
const vatValues = (v: VatInput) => ({ ...v, payable: m(v.payable), remitted: m(v.remitted) });
export async function createVat(user: Actor, v: VatInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  return db.transaction(async (tx) => {
    const [dup] = await tx.select().from(schema.vatPayments).where(and(eq(schema.vatPayments.year, v.year), eq(schema.vatPayments.quarter, v.quarter), eq(schema.vatPayments.source, source)));
    if (dup) throw new UserError(`Q${v.quarter} ${v.year} already exists — edit that row instead.`);
    return insertAudited(user, tx, schema.vatPayments, "vat", { ...vatValues(v), source }, `Added VAT Q${v.quarter} ${v.year}`);
  });
}
export const updateVat = (user: Actor, id: string, v: VatInput) => db.transaction((tx) => updateAudited(user, tx, schema.vatPayments, "vat", id, vatValues(v), `Updated VAT Q${v.quarter} ${v.year}`));
export const deleteVat = (user: Actor, id: string) => db.transaction((tx) => deleteAudited(user, tx, schema.vatPayments, "vat", id, (r) => `Deleted VAT Q${r.quarter} ${r.year}`));

type FeeInput = z.infer<typeof feeSchema>;
const feeValues = (v: FeeInput) => ({ ...v, feeAmount: m(v.feeAmount), paymentDate: v.paid ? v.paymentDate : null });
export async function createFee(user: Actor, v: FeeInput, source: "MANUAL" | "DEMO" = "MANUAL") {
  return db.transaction(async (tx) => {
    const [dup] = await tx.select().from(schema.accountingFees).where(and(eq(schema.accountingFees.year, v.year), eq(schema.accountingFees.month, v.month), eq(schema.accountingFees.source, source)));
    if (dup) throw new UserError("That month already has a fee entry — edit it instead.");
    return insertAudited(user, tx, schema.accountingFees, "accounting_fee", { ...feeValues(v), source }, `Added accounting fee ${v.month}/${v.year}`);
  });
}
export const updateFee = (user: Actor, id: string, v: FeeInput) => db.transaction((tx) => updateAudited(user, tx, schema.accountingFees, "accounting_fee", id, feeValues(v), `Updated accounting fee ${v.month}/${v.year}`));
export const deleteFee = (user: Actor, id: string) => db.transaction((tx) => deleteAudited(user, tx, schema.accountingFees, "accounting_fee", id, (r) => `Deleted accounting fee ${r.month}/${r.year}`));

type OdoInput = z.infer<typeof odometerSchema>;
export const createOdometer = (user: Actor, v: OdoInput, source: "MANUAL" | "DEMO" = "MANUAL") =>
  db.transaction((tx) => insertAudited(user, tx, schema.odometerReadings, "odometer", { ...v, source }, `Added ${v.vehicle} odometer ${v.reading ?? "(missing)"} on ${formatDate(v.date)}`));
export const updateOdometer = (user: Actor, id: string, v: OdoInput) =>
  db.transaction((tx) => updateAudited(user, tx, schema.odometerReadings, "odometer", id, v, `Updated ${v.vehicle} odometer reading`));
export const deleteOdometer = (user: Actor, id: string) =>
  db.transaction((tx) => deleteAudited(user, tx, schema.odometerReadings, "odometer", id, (r) => `Deleted ${r.vehicle} odometer ${r.reading} (${r.date})`));
