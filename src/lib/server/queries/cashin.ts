import { and, asc, desc, eq, getTableColumns, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, toCentsOrNull, type Cents } from "@/lib/money";
import { isISODate, todayISO } from "@/lib/dates";
import { collectionBalance, collectionStatus, type CollectionStatus } from "@/lib/finance";
import { pageParams, viewFilter, type Paged } from "./common";
import { getSettings } from "../settings";

const ci = schema.cashIns;
const bt = schema.bankTransactions;

export interface CashInRow {
  id: string; date: string | null; billingPeriod: string | null; periodStart: string | null; periodEnd: string | null;
  client: string; category: string; description: string | null; referenceNo: string | null;
  billedAmount: Cents | null; grossAmount: Cents; taxAmount: Cents; netAmount: Cents; balance: Cents | null;
  expectedCollectionDate: string | null; depositDate: string | null; bankAccountId: string | null;
  paymentMethod: string | null; remarks: string | null; excluded: boolean; excludedReason: string | null;
  source: string; status: CollectionStatus; depositId: string | null; depositAmount: Cents | null;
  /** Received before the bank ledger starts — its deposit pre-dates the ledger, so it is not flagged as undeposited */
  beforeLedger: boolean;
}

export interface CashInFilters { q?: string; status?: string; category?: string; from?: string; to?: string; sort?: string; dir?: string; page?: string; deposited?: string }

function mapRow(r: typeof ci.$inferSelect & { depositId: string | null; depositAmount: string | null }, today: string, ledgerStart: string | null): CashInRow {
  const base = {
    billedAmount: toCentsOrNull(r.billedAmount), grossAmount: toCents(r.grossAmount), netAmount: toCents(r.netAmount),
    expectedCollectionDate: r.expectedCollectionDate, date: r.date,
  };
  return {
    ...r, ...base, taxAmount: toCents(r.taxAmount),
    balance: collectionBalance(base),
    status: collectionStatus(base, today),
    depositAmount: toCentsOrNull(r.depositAmount),
    beforeLedger: !r.depositId && !!r.date && !!ledgerStart && r.date < ledgerStart,
  };
}

async function baseWhere(f: CashInFilters): Promise<SQL> {
  const conds: SQL[] = [await viewFilter(ci.source)];
  if (f.q) {
    const like = `%${f.q.trim()}%`;
    conds.push(or(ilike(ci.client, like), ilike(ci.billingPeriod, like), ilike(ci.referenceNo, like), ilike(ci.description, like), ilike(ci.remarks, like))!);
  }
  if (f.category) conds.push(eq(ci.category, f.category as never));
  // date filter applies to the collection date, or the period start for uncollected billings
  if (isISODate(f.from)) conds.push(gte(sql`coalesce(${ci.date}, ${ci.periodStart}, ${ci.createdAt}::date)`, f.from));
  if (isISODate(f.to)) conds.push(lte(sql`coalesce(${ci.date}, ${ci.periodStart}, ${ci.createdAt}::date)`, f.to));
  if (f.deposited === "yes") conds.push(sql`${bt.id} is not null`);
  if (f.deposited === "no") conds.push(and(sql`${bt.id} is null`, sql`${ci.netAmount} > 0`)!);
  return and(...conds)!;
}

/** All matching collections (status is time-dependent, so it is derived in code, then filtered). */
export async function allCashIns(f: CashInFilters = {}): Promise<CashInRow[]> {
  const today = todayISO();
  const dir = f.dir === "asc" ? asc : desc;
  const sortCol = f.sort === "amount" ? ci.netAmount : f.sort === "client" ? ci.client : f.sort === "period" ? ci.periodStart : sql`coalesce(${ci.date}, ${ci.periodStart})`;
  const rows = await db.select({ ...getTableColumns(ci), depositId: bt.id, depositAmount: bt.cashIn })
    .from(ci).leftJoin(bt, eq(bt.cashInId, ci.id))
    .where(await baseWhere(f))
    .orderBy(dir(sortCol), desc(ci.createdAt));
  const ledgerStart = await earliestLedgerDate();
  const mapped = rows.map((r) => mapRow(r, today, ledgerStart));
  return mapped.filter((r) => (!f.status || r.status === f.status) && (f.deposited !== "no" || !r.beforeLedger));
}

export async function listCashIns(f: CashInFilters, pageSize = 25): Promise<Paged<CashInRow> & { totals: CashInTotals }> {
  const all = await allCashIns(f);
  const { page, offset } = pageParams(f.page, pageSize);
  return { rows: all.slice(offset, offset + pageSize), total: all.length, page, pageSize, pages: Math.max(1, Math.ceil(all.length / pageSize)), totals: cashInTotals(all) };
}

export interface CashInTotals { collected: Cents; tax: Cents; gross: Cents; outstanding: Cents; outstandingCount: number; unknownAmountCount: number; undeposited: Cents; excludedCount: number }

export function cashInTotals(rows: CashInRow[]): CashInTotals {
  const live = rows.filter((r) => !r.excluded);
  const open = live.filter((r) => r.status !== "Collected");
  return {
    collected: live.reduce((a, r) => a + r.netAmount, 0),
    tax: live.reduce((a, r) => a + r.taxAmount, 0),
    gross: live.reduce((a, r) => a + r.grossAmount, 0),
    outstanding: open.reduce((a, r) => a + (r.balance ?? 0), 0),
    outstandingCount: open.length,
    unknownAmountCount: open.filter((r) => r.billedAmount === null).length,
    undeposited: live.filter((r) => r.netAmount > 0 && !r.depositId && !r.beforeLedger).reduce((a, r) => a + r.netAmount, 0),
    excludedCount: rows.length - live.length,
  };
}

export async function getCashIn(id: string): Promise<CashInRow | null> {
  const [r] = await db.select({ ...getTableColumns(ci), depositId: bt.id, depositAmount: bt.cashIn }).from(ci).leftJoin(bt, eq(bt.cashInId, ci.id)).where(eq(ci.id, id));
  return r ? mapRow(r, todayISO(), await earliestLedgerDate()) : null;
}

/**
 * Possible duplicates of a collection being entered: same reference number, or the same
 * billing period + client, or the same net amount within 7 days.
 */
export async function findCashInDuplicates(v: { id?: string; referenceNo?: string | null; billingPeriod?: string | null; client: string; netAmount: Cents; date?: string | null }) {
  const conds: SQL[] = [];
  if (v.referenceNo) conds.push(eq(ci.referenceNo, v.referenceNo));
  if (v.billingPeriod) conds.push(and(ilike(ci.billingPeriod, v.billingPeriod), ilike(ci.client, v.client))!);
  if (v.netAmount > 0) {
    const amt = eq(ci.netAmount, String(v.netAmount / 100));
    conds.push(v.date ? and(amt, sql`abs(coalesce(${ci.date}, ${v.date}::date) - ${v.date}::date) <= 7`)! : amt);
  }
  if (!conds.length) return [];
  const rows = await db.select({ id: ci.id, date: ci.date, billingPeriod: ci.billingPeriod, client: ci.client, netAmount: ci.netAmount, referenceNo: ci.referenceNo })
    .from(ci).where(and(or(...conds), await viewFilter(ci.source), v.id ? sql`${ci.id} <> ${v.id}` : undefined));
  return rows.map((r) => ({ ...r, netAmount: toCents(r.netAmount) }));
}

/** Collections (net received, excluding flagged rows) grouped by month of the collection date. */
export async function collectionsByMonth(from: string, to: string): Promise<Map<string, Cents>> {
  const rows = await db.select({ m: sql<string>`to_char(${ci.date}, 'YYYY-MM')`, t: sql<string>`sum(${ci.netAmount})` })
    .from(ci).where(and(await viewFilter(ci.source), eq(ci.excluded, false), gte(ci.date, from), lte(ci.date, to))).groupBy(sql`1`);
  return new Map(rows.map((r) => [r.m, toCents(r.t)]));
}

/** Opening date of the bank ledger (earliest active account in the current data view). */
async function earliestLedgerDate(): Promise<string | null> {
  const s = await getSettings();
  const accts = await db.select({ d: schema.bankAccounts.openingDate, name: schema.bankAccounts.name }).from(schema.bankAccounts);
  const ds = accts.filter((a) => (s.dataView === "demo") === a.name.startsWith("[DEMO]")).map((a) => a.d).sort();
  return ds[0] ?? null;
}

/** Bank accounts in the current data view (demo accounts are named "[DEMO] …"). */
export async function listBankAccounts() {
  const s = await getSettings();
  const all = await db.select().from(schema.bankAccounts).orderBy(asc(schema.bankAccounts.name));
  return all.filter((a) => (s.dataView === "demo") === a.name.startsWith("[DEMO]"));
}
