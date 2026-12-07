import { db, schema, type Tx } from "@/db";
import type { CurrentUser } from "./auth";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "IMPORT" | "LOGIN" | "SETTINGS" | "EXPORT" | "UPLOAD" | "ROLLBACK";

/** Record who did what, when, with before/after snapshots. Call inside the same transaction as the change. */
export async function audit(
  tx: Tx | typeof db,
  user: Pick<CurrentUser, "id" | "name"> | null,
  action: AuditAction,
  entity: string,
  entityId: string | null,
  summary: string,
  before?: unknown,
  after?: unknown,
) {
  await tx.insert(schema.auditLogs).values({
    userId: user?.id ?? null,
    userName: user?.name ?? "System",
    action, entity, entityId, summary,
    before: before === undefined ? null : (JSON.parse(JSON.stringify(before)) as never),
    after: after === undefined ? null : (JSON.parse(JSON.stringify(after)) as never),
  });
}

/** Fields that changed between two snapshots (for a readable audit summary). */
export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const skip = new Set(["updatedAt", "createdAt", "updatedById"]);
  return Object.keys(after).filter((k) => !skip.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}
