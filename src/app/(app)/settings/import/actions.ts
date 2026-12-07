"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/server/auth";
import { runAction, UserError, type FormState } from "@/lib/server/action";
import { parseWorkbook, type ParsedWorkbook, type SheetKey } from "@/lib/import/parse";
import { markDuplicates, commitImport, rollbackImport } from "@/lib/import/commit";
import { getSettings } from "@/lib/server/settings";
import { sanitizeFileName } from "@/lib/server/storage";

const MAX = 15 * 1024 * 1024;

export async function uploadWorkbookAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("import");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose the Excel workbook (.xlsx) to import.");
    if (file.size > MAX) throw new UserError("The file is larger than 15 MB.");
    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.subarray(0, 2).toString() !== "PK") throw new UserError("That is not an .xlsx workbook. Save it as Excel Workbook (.xlsx) and try again.");
    const cats = (await db.select().from(schema.expenseCategories)).map((c) => c.name);
    const s = await getSettings();
    const feeYear = Number(fd.get("feeYear")) || undefined;
    let parsed: ParsedWorkbook;
    try { parsed = await parseWorkbook(buf, { categories: cats, feeYear, defaultClient: s.defaultClient }); }
    catch (e) { console.error(e); throw new UserError("The workbook could not be read. Make sure it is a valid .xlsx file."); }
    await markDuplicates(parsed);
    const [batch] = await db.insert(schema.importBatches).values({ fileName: sanitizeFileName(file.name), payload: parsed as never, createdById: user.id }).returning({ id: schema.importBatches.id });
    return { ok: true, redirectTo: `/settings/import/${batch.id}` };
  });
}

export async function commitImportAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("import");
    const id = String(fd.get("batchId"));
    const sheets = fd.getAll("sheets").map(String) as SheetKey[];
    if (!sheets.length) throw new UserError("Select at least one sheet to import.");
    const [batch] = await db.select().from(schema.importBatches).where(eq(schema.importBatches.id, id));
    if (!batch) throw new UserError("Import not found.");
    if (batch.status !== "PREVIEW") throw new UserError("This import was already processed.");
    // re-check duplicates at commit time (records may have been added since the preview)
    const parsed = await markDuplicates(batch.payload as ParsedWorkbook);
    await commitImport(user, id, parsed, sheets);
    revalidatePath("/", "layout");
    return { ok: true, redirectTo: `/settings/import/${id}?done=1` };
  });
}

export async function discardImportAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    await requirePermission("import");
    await db.update(schema.importBatches).set({ status: "DISCARDED" }).where(eq(schema.importBatches.id, id));
    return { ok: true, redirectTo: "/settings/import" };
  });
}

export async function rollbackImportAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("import");
    await rollbackImport(user, id);
    revalidatePath("/", "layout");
    return { ok: true, redirectTo: `/settings/import/${id}` };
  });
}
