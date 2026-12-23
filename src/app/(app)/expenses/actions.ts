"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, type FormState } from "@/lib/server/action";
import { expenseSchema } from "@/lib/validation";
import { createExpense, updateExpense, deleteExpense } from "@/lib/server/services";
import { saveUploads, removeAttachment, purgeFiles } from "@/lib/server/attachments";

function refresh() {
  for (const p of ["/", "/expenses", "/monthly-summary", "/vehicle-summary", "/reports", "/odometer", "/vehicles"]) revalidatePath(p, "layout");
}

export async function saveExpenseAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const id = String(fd.get("id") ?? "");
    // Adding is allowed for Expense Encoders; changing an existing expense needs full finance access.
    const user = await requirePermission(id ? "finance:write" : "expenses:add");
    const v = parseForm(expenseSchema, fd);
    const row = id ? await updateExpense(user, id, v) : await createExpense(user, v);
    await saveUploads(user, fd, "expense", row.id);
    refresh();
    const again = fd.get("_saveAndNew") === "1";
    return { ok: true, message: id ? "Expense updated." : "Expense saved.", redirectTo: again ? "/expenses/new?saved=1" : `/expenses?saved=${id ? "updated" : "created"}` };
  });
}

export async function deleteExpenseAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("finance:write");
    const r = await deleteExpense(user, id);
    await purgeFiles(r.attachmentKeys);
    refresh();
    return { ok: true, redirectTo: "/expenses?saved=deleted" };
  });
}

export async function deleteAttachmentAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("finance:write");
    await removeAttachment(user, id);
    revalidatePath("/expenses");
    return { ok: true };
  });
}
