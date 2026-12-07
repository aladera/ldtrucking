import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageParams } from "./common";

const a = schema.auditLogs;

export async function auditTrail(entity: string, entityId: string) {
  return db.select().from(a).where(and(eq(a.entity, entity), eq(a.entityId, entityId))).orderBy(desc(a.createdAt)).limit(100);
}

export async function listAudit(f: { q?: string; entity?: string; action?: string; page?: string }, pageSize = 50) {
  const conds = [];
  if (f.entity) conds.push(eq(a.entity, f.entity));
  if (f.action) conds.push(eq(a.action, f.action));
  if (f.q) conds.push(or(ilike(a.summary, `%${f.q}%`), ilike(a.userName, `%${f.q}%`)));
  const where = conds.length ? and(...conds) : undefined;
  const { page, offset } = pageParams(f.page, pageSize);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(a).where(where);
  const rows = await db.select({ id: a.id, createdAt: a.createdAt, userName: a.userName, action: a.action, entity: a.entity, entityId: a.entityId, summary: a.summary })
    .from(a).where(where).orderBy(desc(a.createdAt)).limit(pageSize).offset(offset);
  return { rows, total: n, page, pageSize, pages: Math.max(1, Math.ceil(n / pageSize)) };
}
