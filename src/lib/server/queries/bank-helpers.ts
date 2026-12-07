import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/dates";
import { peso, toCents } from "@/lib/money";
import { viewFilter } from "./common";

/** Collections that have money received but no deposit yet (plus the one already linked, when editing). */
export async function depositableCollections(includeId?: string | null) {
  const ci = schema.cashIns, bt = schema.bankTransactions;
  const rows = await db.select({ id: ci.id, period: ci.billingPeriod, client: ci.client, net: ci.netAmount, date: ci.date })
    .from(ci).leftJoin(bt, eq(bt.cashInId, ci.id))
    .where(and(await viewFilter(ci.source), eq(ci.excluded, false), sql`${ci.netAmount} > 0`, includeId ? sql`(${bt.id} is null or ${ci.id} = ${includeId})` : isNull(bt.id)))
    .orderBy(sql`${ci.date} desc nulls last`);
  return rows.map((r) => ({ id: r.id, label: `${r.period ?? r.client} · ${peso(toCents(r.net))} · ${formatDate(r.date)}` }));
}
