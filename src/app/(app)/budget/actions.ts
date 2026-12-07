"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, type FormState } from "@/lib/server/action";
import { budgetEntrySchema, budgetBeginningSchema } from "@/lib/validation";
import { createBudgetEntry, updateBudgetEntry, deleteBudgetEntry } from "@/lib/server/services";
import { getSettings, saveSettings } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";
import { db } from "@/db";
import { peso } from "@/lib/money";

function refresh() { for (const p of ["/", "/budget", "/reports"]) revalidatePath(p); }

export async function saveBudgetEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? "");
    const v = parseForm(budgetEntrySchema, fd);
    if (id) await updateBudgetEntry(user, id, v); else await createBudgetEntry(user, v);
    refresh();
    return { ok: true, redirectTo: `/budget?saved=${id ? "updated" : "created"}` };
  });
}
export async function deleteBudgetEntryAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteBudgetEntry(user, id); refresh(); return { ok: true }; });
}
export async function saveBeginningAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const v = parseForm(budgetBeginningSchema, fd);
    const before = await getSettings();
    await saveSettings(v);
    await audit(db, user, "SETTINGS", "budget", null, `Budget beginning balance set to ${peso(v.budgetBeginningBalance)} as of ${v.budgetBeginningDate}`,
      { budgetBeginningBalance: before.budgetBeginningBalance, budgetBeginningDate: before.budgetBeginningDate }, v);
    refresh();
    return { ok: true, redirectTo: "/budget?saved=beginning" };
  });
}
