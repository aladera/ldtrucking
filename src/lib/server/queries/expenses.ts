import { and, asc, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, parseMoneyInput, type Cents } from "@/lib/money";
import { isISODate } from "@/lib/dates";
import { unusualThresholds } from "@/lib/finance";
import { getSettings } from "../settings";
import { pageParams, viewFilter, type Paged } from "./common";

const e = schema.expenses;
const c = schema.expenseCategories;

export interface ExpenseFilters {
  q?: string; vehicle?: string; categoryId?: string; from?: string; to?: string;
  min?: string; max?: string; sort?: string; dir?: string; page?: string; unusual?: string; source?: string;
  /** "1" = Fuel expenses of a truck saved without an odometer reading */
  fuelNoOdo?: string;
}

export interface ExpenseRow {
  id: string; date: string; description: string; vehicle: string; categoryId: string; categoryName: string;
  originalCategory: string | null; amount: Cents; odometer: number | null; liters: number | null; paymentMethod: string | null;
  referenceNo: string | null; remarks: string | null; source: string; unusual: boolean; attachments: number;
}

export async function expenseWhere(f: ExpenseFilters): Promise<SQL> {
  const conds: SQL[] = [await viewFilter(e.source)];
  if (f.q) {
    const like = `%${f.q.trim()}%`;
    conds.push(or(ilike(e.description, like), ilike(e.originalCategory, like), ilike(e.referenceNo, like), ilike(e.remarks, like))!);
  }
  if (f.vehicle && ["NFS", "NEP", "NIG", "SHARED"].includes(f.vehicle)) conds.push(eq(e.vehicle, f.vehicle as never));
  if (f.categoryId) conds.push(eq(e.categoryId, f.categoryId));
  if (isISODate(f.from)) conds.push(gte(e.date, f.from));
  if (isISODate(f.to)) conds.push(lte(e.date, f.to));
  const min = parseMoneyInput(f.min ?? null), max = parseMoneyInput(f.max ?? null);
  if (min !== null) conds.push(gte(e.amount, String(min / 100)));
  if (max !== null) conds.push(lte(e.amount, String(max / 100)));
  if (f.source && ["MANUAL", "IMPORT"].includes(f.source)) conds.push(eq(e.source, f.source as never));
  if (f.fuelNoOdo === "1") conds.push(sql`${e.odometer} is null and ${e.vehicle} <> 'SHARED' and ${e.source} <> 'IMPORT' and ${e.categoryId} in (select id from expense_categories where name = 'Fuel')`);
  return and(...conds)!;
}

/** Per-category "unusually high" thresholds computed from all (view-filtered) expenses. */
export async function getUnusualThresholds(): Promise<Map<string, Cents>> {
  const s = await getSettings();
  const rows = await db.select({ categoryId: e.categoryId, amount: e.amount }).from(e).where(await viewFilter(e.source));
  return unusualThresholds(rows.map((r) => ({ categoryId: r.categoryId, amount: toCents(r.amount) })), s.unusualMultiplier);
}

const SORTS = { date: e.date, amount: e.amount, description: e.description, vehicle: e.vehicle, category: c.name } as const;

export async function listExpenses(f: ExpenseFilters, pageSize = 25): Promise<Paged<ExpenseRow> & { totalAmount: Cents; thresholds: Map<string, Cents> }> {
  const where = await expenseWhere(f);
  const thresholds = await getUnusualThresholds();
  let finalWhere = where;
  if (f.unusual === "1") {
    const parts = [...thresholds].map(([cat, t]) => and(eq(e.categoryId, cat), sql`${e.amount} > ${t / 100}`)!);
    finalWhere = and(where, parts.length ? or(...parts)! : sql`false`)!;
  }
  const { page, offset } = pageParams(f.page, pageSize);
  const sortCol = SORTS[(f.sort as keyof typeof SORTS) ?? "date"] ?? e.date;
  const order = f.dir === "asc" ? asc(sortCol) : desc(sortCol);

  const [agg] = await db.select({ n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${e.amount}),0)` })
    .from(e).innerJoin(c, eq(e.categoryId, c.id)).where(finalWhere);
  const rows = await db.select({
    id: e.id, date: e.date, description: e.description, vehicle: e.vehicle, categoryId: e.categoryId, categoryName: c.name,
    originalCategory: e.originalCategory, amount: e.amount, odometer: e.odometer, liters: e.liters, paymentMethod: e.paymentMethod,
    referenceNo: e.referenceNo, remarks: e.remarks, source: e.source,
    attachments: sql<number>`(select count(*)::int from ${schema.attachments} a where a.entity_type = 'expense' and a.entity_id = ${e.id})`,
  }).from(e).innerJoin(c, eq(e.categoryId, c.id)).where(finalWhere).orderBy(order, desc(e.createdAt)).limit(pageSize).offset(offset);

  return {
    rows: rows.map((r) => {
      const amount = toCents(r.amount);
      const t = thresholds.get(r.categoryId);
      return { ...r, amount, liters: r.liters === null ? null : Number(r.liters), unusual: t !== undefined && amount > t };
    }),
    total: agg.n, page, pageSize, pages: Math.max(1, Math.ceil(agg.n / pageSize)), totalAmount: toCents(agg.total), thresholds,
  };
}

export async function getExpense(id: string) {
  const [r] = await db.select({ e, categoryName: c.name }).from(e).innerJoin(c, eq(e.categoryId, c.id)).where(eq(e.id, id));
  return r ? { ...r.e, categoryName: r.categoryName, amountCents: toCents(r.e.amount) } : null;
}

export async function listCategories(activeOnly = false) {
  const rows = await db.select().from(c).orderBy(asc(c.sortOrder), asc(c.name));
  return activeOnly ? rows.filter((r) => r.active) : rows;
}

/** Sum of expenses grouped by any combination of month / category / vehicle within a date range. */
export async function expenseAggregates(from: string, to: string, extra?: SQL) {
  const rows = await db.select({
    month: sql<string>`to_char(${e.date}, 'YYYY-MM')`,
    categoryId: e.categoryId, categoryName: c.name, sortOrder: c.sortOrder, vehicle: e.vehicle,
    total: sql<string>`sum(${e.amount})`, n: sql<number>`count(*)::int`,
  }).from(e).innerJoin(c, eq(e.categoryId, c.id))
    .where(and(await viewFilter(e.source), gte(e.date, from), lte(e.date, to), extra))
    .groupBy(sql`1`, e.categoryId, c.name, c.sortOrder, e.vehicle);
  return rows.map((r) => ({ ...r, total: toCents(r.total) }));
}

export async function attachmentsFor(entityType: string, entityId: string) {
  return db.select().from(schema.attachments)
    .where(and(eq(schema.attachments.entityType, entityType), eq(schema.attachments.entityId, entityId)))
    .orderBy(asc(schema.attachments.createdAt));
}
