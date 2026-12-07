import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { storeFile, deleteStoredFile, sanitizeFileName, MAX_UPLOAD_BYTES } from "./storage";
import { audit } from "./audit";
import { UserError } from "./action";
import type { CurrentUser } from "./auth";

/** Validate and store every file in the form's "attachments" field, linked to a record. */
export async function saveUploads(user: CurrentUser, fd: FormData, entityType: string, entityId: string) {
  const files = fd.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);
  for (const f of files) {
    if (f.size > MAX_UPLOAD_BYTES) throw new UserError(`${f.name} is larger than 10 MB.`);
    const buf = Buffer.from(await f.arrayBuffer());
    let stored;
    try { stored = await storeFile(buf, entityType); } catch (e) { throw new UserError(`${f.name}: ${(e as Error).message}`); }
    const [row] = await db.insert(schema.attachments).values({
      entityType, entityId, fileName: sanitizeFileName(f.name), mimeType: stored.mime, size: buf.length, storageKey: stored.key, uploadedById: user.id,
    }).returning();
    await audit(db, user, "UPLOAD", entityType, entityId, `Attached ${row.fileName}`);
  }
  return files.length;
}

export async function removeAttachment(user: CurrentUser, id: string) {
  const [row] = await db.delete(schema.attachments).where(eq(schema.attachments.id, id)).returning();
  if (!row) return;
  await deleteStoredFile(row.storageKey);
  await audit(db, user, "DELETE", row.entityType, row.entityId, `Removed attachment ${row.fileName}`);
}

export async function purgeFiles(keys: string[]) {
  for (const k of keys) await deleteStoredFile(k);
}
