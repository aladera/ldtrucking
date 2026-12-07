import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { centsToDb } from "@/lib/money";
import { defaultExpectedCollectionDate } from "@/lib/finance";
import { audit } from "@/lib/server/audit";
import { getSettings, saveSettings } from "@/lib/server/settings";
import type { CurrentUser } from "@/lib/server/auth";
import { type ParsedWorkbook, type SheetKey, type ImportRow, SHEET_LABELS } from "./parse";

export const IMPORT_BANK_ACCOUNT = "BDO Account (from workbook)";
const real = (col: Parameters<typeof ne>[0]) => ne(col, "DEMO");

/** Mark rows that already exist in the database (re-import of the same file, or the same transaction entered manually). */
export async function markDuplicates(p: ParsedWorkbook): Promise<ParsedWorkbook> {
  const refsIn = async (table: { importRef: never; source: never }, refs: string[]) => {
    if (!refs.length) return new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = table as any;
    const rows = await db.select({ r: t.importRef }).from(t).where(and(inArray(t.importRef, refs), real(t.source)));
    return new Set(rows.map((x: { r: string }) => x.r));
  };
  const flag = <T,>(rows: ImportRow<T>[], refs: Set<string>, keyed: Map<string, string>, key: (r: ImportRow<T>) => string) => {
    for (const r of rows) {
      if (refs.has(r.ref)) r.duplicateOf = "Already imported from this row of the workbook";
      else if (keyed.has(key(r))) r.duplicateOf = keyed.get(key(r));
    }
  };

  // Expenses
  {
    const e = schema.expenses;
    const existing = await db.select({ date: e.date, vehicle: e.vehicle, amount: e.amount, d: sql<string>`lower(${e.description})` }).from(e).where(real(e.source));
    const keyed = new Map(existing.map((x) => [`${x.date}|${x.vehicle}|${Math.round(Number(x.amount) * 100)}|${x.d}`, "Same date, vehicle, amount and description already recorded"]));
    flag(p.expenses, await refsIn(e as never, p.expenses.map((x) => x.ref)), keyed, (r) => { const d = r.data; return `${d.date}|${d.vehicle}|${d.amount}|${d.description.toLowerCase()}`; });
  }
  // Collections
  {
    const c = schema.cashIns;
    const existing = await db.select({ p: sql<string>`lower(coalesce(${c.billingPeriod},''))`, n: c.netAmount }).from(c).where(real(c.source));
    const keyed = new Map(existing.map((x) => [`${x.p}|${Math.round(Number(x.n) * 100)}`, "A collection for the same billing period and amount already exists"]));
    flag(p.collections, await refsIn(c as never, p.collections.map((x) => x.ref)), keyed, (r) => { const d = r.data; return `${(d.billingPeriod ?? "").toLowerCase()}|${d.netAmount}`; });
  }
  // Bank
  {
    const b = schema.bankTransactions;
    const existing = await db.select({ date: b.date, i: b.cashIn, o: b.cashOut, d: sql<string>`lower(${b.description})` }).from(b).where(real(b.source));
    const keyed = new Map(existing.map((x) => [`${x.date}|${Math.round(Number(x.i) * 100)}|${Math.round(Number(x.o) * 100)}|${x.d}`, "Same bank transaction already recorded"]));
    flag(p.bank, await refsIn(b as never, p.bank.map((x) => x.ref)), keyed, (r) => { const d = r.data; return `${d.date}|${d.cashIn}|${d.cashOut}|${d.description.toLowerCase()}`; });
  }
  // Budget
  {
    const b = schema.budgetEntries;
    const existing = await db.select({ date: b.date, t: b.type, a: b.amount }).from(b).where(real(b.source));
    const keyed = new Map(existing.map((x) => [`${x.date}|${x.t}|${Math.round(Number(x.a) * 100)}`, "Same budget entry already recorded"]));
    flag(p.budget, await refsIn(b as never, p.budget.map((x) => x.ref)), keyed, (r) => { const d = r.data; return `${d.date}|${d.type}|${d.amount}`; });
  }
  // VAT / fees: one row per period
  {
    const v = await db.select({ y: schema.vatPayments.year, q: schema.vatPayments.quarter }).from(schema.vatPayments).where(real(schema.vatPayments.source));
    const keyed = new Map(v.map((x) => [`${x.y}|${x.q}`, "This quarter already exists in the VAT tracker"]));
    flag(p.vat, new Set(), keyed, (r) => { const d = r.data; return `${d.year}|${d.quarter}`; });
    const f = await db.select({ y: schema.accountingFees.year, m: schema.accountingFees.month }).from(schema.accountingFees).where(real(schema.accountingFees.source));
    const fk = new Map(f.map((x) => [`${x.y}|${x.m}`, "This month already exists in the fee ledger"]));
    flag(p.fees, new Set(), fk, (r) => { const d = r.data; return `${d.year}|${d.month}`; });
  }
  // Odometer
  {
    const o = schema.odometerReadings;
    const existing = await db.select({ v: o.vehicle, d: o.date, r: o.reading }).from(o).where(real(o.source));
    const keyed = new Map(existing.map((x) => [`${x.v}|${x.d}|${x.r ?? ""}`, "Same reading already logged"]));
    flag(p.odometer, new Set(), keyed, (r) => { const d = r.data; return `${d.vehicle}|${d.date}|${d.reading ?? ""}`; });
  }
  return p;
}

export function sheetCounts(p: ParsedWorkbook) {
  const keys: SheetKey[] = ["expenses", "collections", "bank", "budget", "vat", "fees", "odometer"];
  return keys.map((k) => {
    const rows = p[k] as ImportRow<unknown>[];
    return {
      key: k, label: SHEET_LABELS[k], total: rows.length,
      ready: rows.filter((r) => !r.errors.length && !r.duplicateOf).length,
      errors: rows.filter((r) => r.errors.length).length,
      duplicates: rows.filter((r) => !r.errors.length && r.duplicateOf).length,
      warnings: rows.filter((r) => r.warnings.length && !r.errors.length && !r.duplicateOf).length,
    };
  });
}

const importable = <T,>(rows: ImportRow<T>[]) => rows.filter((r) => !r.errors.length && !r.duplicateOf);

/** Write the selected sheets in one transaction. Returns counts per sheet. */
export async function commitImport(user: CurrentUser, batchId: string, p: ParsedWorkbook, sheets: SheetKey[]) {
  const s = await getSettings();
  const client = s.defaultClient || "Customer (not named in workbook)";
  const on = (k: SheetKey) => sheets.includes(k);
  const counts: Record<string, number> = {};
  const created: { bankAccountId?: string; settings?: Record<string, unknown> } = {};

  await db.transaction(async (tx: Tx) => {
    const base = { source: "IMPORT" as const, importBatchId: batchId, createdById: user.id, updatedById: user.id };
    const cats = await tx.select().from(schema.expenseCategories);
    const catId = (name: string) => cats.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id ?? cats.find((c) => c.name.startsWith("Others"))!.id;

    // Collections first (deposits link to them)
    const cashInIds = new Map<string, string>();
    if (on("collections")) {
      for (const r of importable(p.collections)) {
        const d = r.data;
        const [row] = await tx.insert(schema.cashIns).values({
          ...base, importRef: r.ref, date: d.date, billingPeriod: d.billingPeriod, periodStart: d.periodStart, periodEnd: d.periodEnd, client,
          category: "CUSTOMER_BILLING", description: d.billingPeriod ? `Billing collection ${d.billingPeriod}` : "Billing collection",
          billedAmount: d.netAmount ? centsToDb(d.grossAmount) : null, grossAmount: centsToDb(d.grossAmount), taxAmount: centsToDb(d.taxAmount), netAmount: centsToDb(d.netAmount),
          expectedCollectionDate: defaultExpectedCollectionDate(d.periodEnd, s.collectionTermDays), paymentMethod: d.netAmount ? "Check" : null,
          remarks: d.remarks, excluded: d.excluded, excludedReason: d.excludedReason,
        }).returning({ id: schema.cashIns.id });
        cashInIds.set(r.ref, row.id);
      }
      counts.collections = cashInIds.size;
    }

    // Bank account + ledger
    if (on("bank")) {
      let [acct] = await tx.select().from(schema.bankAccounts).where(eq(schema.bankAccounts.name, IMPORT_BANK_ACCOUNT));
      if (!acct) {
        [acct] = await tx.insert(schema.bankAccounts).values({
          name: IMPORT_BANK_ACCOUNT, bankName: "BDO", openingBalance: centsToDb(p.bankOpening?.balance ?? 0), openingDate: p.bankOpening?.date ?? "2026-01-01",
        }).returning();
        created.bankAccountId = acct.id;
      }
      let n = 0;
      for (const r of importable(p.bank)) {
        const d = r.data;
        const cashInId = d.cashInRef ? cashInIds.get(d.cashInRef) ?? null : null;
        await tx.insert(schema.bankTransactions).values({
          ...base, importRef: r.ref, bankAccountId: acct.id, date: d.date, sequence: d.sequence, checkAmount: d.checkAmount === null ? null : centsToDb(d.checkAmount),
          cashOut: centsToDb(d.cashOut), cashIn: centsToDb(d.cashIn), affectsBalance: d.affectsBalance, description: d.description, cashInId,
        });
        if (cashInId) await tx.update(schema.cashIns).set({ depositDate: d.date, bankAccountId: acct.id }).where(eq(schema.cashIns.id, cashInId));
        n++;
      }
      counts.bank = n;
    }

    // Expenses (+ odometer readings that came from the expense log)
    const expenseIds = new Map<string, string>();
    if (on("expenses")) {
      for (const r of importable(p.expenses)) {
        const d = r.data;
        const [row] = await tx.insert(schema.expenses).values({
          ...base, importRef: r.ref, date: d.date, description: d.description, vehicle: d.vehicle, categoryId: catId(d.category),
          originalCategory: d.originalCategory, amount: centsToDb(d.amount), odometer: d.odometer,
        }).returning({ id: schema.expenses.id });
        expenseIds.set(r.ref, row.id);
      }
      counts.expenses = expenseIds.size;
    }

    if (on("odometer")) {
      let n = 0;
      for (const r of importable(p.odometer)) {
        const d = r.data;
        const expId = d.fromExpenseRef ? expenseIds.get(d.fromExpenseRef) : undefined;
        if (d.fromExpenseRef && !expId) continue; // its expense was not imported
        await tx.insert(schema.odometerReadings).values({ ...base, importRef: expId ? `exp:${expId}` : r.ref, vehicle: d.vehicle, date: d.date, reading: d.reading, notes: d.notes });
        n++;
      }
      counts.odometer = n;
    }

    if (on("budget")) {
      if (p.budgetBeginning && (s.budgetBeginningBalance === 0 || s.budgetBeginningBalance === p.budgetBeginning.balance)) {
        created.settings = { budgetBeginningBalance: s.budgetBeginningBalance, budgetBeginningDate: s.budgetBeginningDate };
        await saveSettings({ budgetBeginningBalance: p.budgetBeginning.balance, budgetBeginningDate: p.budgetBeginning.date }, tx);
      }
      let n = 0;
      for (const r of importable(p.budget)) {
        const d = r.data;
        await tx.insert(schema.budgetEntries).values({ ...base, importRef: r.ref, date: d.date, sequence: d.sequence, type: d.type, amount: centsToDb(d.amount), dateCoverage: d.dateCoverage,
          statedBalance: d.statedBalance === null ? null : centsToDb(d.statedBalance), remarks: d.remarks });
        n++;
      }
      counts.budget = n;
    }

    if (on("vat")) {
      let n = 0;
      for (const r of importable(p.vat)) {
        const d = r.data;
        await tx.insert(schema.vatPayments).values({ ...base, year: d.year, quarter: d.quarter, dueDate: d.dueDate, payable: d.payable === null ? null : centsToDb(d.payable),
          remitted: d.remitted === null ? null : centsToDb(d.remitted), paymentDate: d.paymentDate, notes: d.notes });
        n++;
      }
      counts.vat = n;
    }

    if (on("fees")) {
      let n = 0;
      for (const r of importable(p.fees)) {
        const d = r.data;
        await tx.insert(schema.accountingFees).values({ ...base, year: d.year, month: d.month, feeAmount: d.feeAmount === null ? null : centsToDb(d.feeAmount), paid: d.paid, paymentDate: d.paymentDate, notes: d.notes });
        n++;
      }
      counts.fees = n;
    }

    await tx.update(schema.importBatches).set({ status: "COMMITTED", committedAt: new Date(), summary: { counts, created } as never }).where(eq(schema.importBatches.id, batchId));
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    await audit(tx, user, "IMPORT", "import", batchId, `Imported ${total} records from Excel (${Object.entries(counts).map(([k, v]) => `${SHEET_LABELS[k as SheetKey]}: ${v}`).join(", ")})`, undefined, counts);
  });
  return counts;
}

/** Remove everything a committed import created (admin "undo"). */
export async function rollbackImport(user: CurrentUser, batchId: string) {
  const [batch] = await db.select().from(schema.importBatches).where(eq(schema.importBatches.id, batchId));
  if (!batch || batch.status !== "COMMITTED") throw new Error("Only a committed import can be rolled back.");
  const summary = (batch.summary ?? {}) as { created?: { bankAccountId?: string; settings?: Record<string, unknown> } };
  await db.transaction(async (tx) => {
    const b = batchId;
    const odoExp = await tx.select({ id: schema.expenses.id }).from(schema.expenses).where(eq(schema.expenses.importBatchId, b));
    await tx.delete(schema.bankTransactions).where(eq(schema.bankTransactions.importBatchId, b));
    await tx.delete(schema.cashIns).where(eq(schema.cashIns.importBatchId, b));
    if (odoExp.length) await tx.delete(schema.odometerReadings).where(inArray(schema.odometerReadings.importRef, odoExp.map((x) => `exp:${x.id}`)));
    await tx.delete(schema.odometerReadings).where(eq(schema.odometerReadings.importBatchId, b));
    await tx.delete(schema.expenses).where(eq(schema.expenses.importBatchId, b));
    await tx.delete(schema.budgetEntries).where(eq(schema.budgetEntries.importBatchId, b));
    await tx.delete(schema.vatPayments).where(eq(schema.vatPayments.importBatchId, b));
    await tx.delete(schema.accountingFees).where(eq(schema.accountingFees.importBatchId, b));
    if (summary.created?.bankAccountId) {
      const [left] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.bankTransactions).where(eq(schema.bankTransactions.bankAccountId, summary.created.bankAccountId));
      if (!left.n) {
        await tx.delete(schema.bankStatementBalances).where(eq(schema.bankStatementBalances.bankAccountId, summary.created.bankAccountId));
        await tx.update(schema.cashIns).set({ bankAccountId: null }).where(eq(schema.cashIns.bankAccountId, summary.created.bankAccountId));
        await tx.delete(schema.bankAccounts).where(eq(schema.bankAccounts.id, summary.created.bankAccountId));
      }
    }
    if (summary.created?.settings) await saveSettings(summary.created.settings as never, tx);
    await tx.update(schema.importBatches).set({ status: "ROLLED_BACK" }).where(eq(schema.importBatches.id, b));
    await audit(tx, user, "ROLLBACK", "import", b, `Rolled back import of ${batch.fileName}`);
  });
}
