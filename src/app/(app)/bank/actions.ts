"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, type FormState } from "@/lib/server/action";
import { bankTxSchema, bankAccountSchema, statementSchema } from "@/lib/validation";
import { createBankTx, updateBankTx, deleteBankTx, moveBankTx, setCleared, saveBankAccount, saveStatementBalance, deleteStatementBalance } from "@/lib/server/services";

function refresh() { for (const p of ["/", "/bank", "/bank/reconcile", "/cash-in", "/reports"]) revalidatePath(p); }

export async function saveBankTxAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? "");
    const v = parseForm(bankTxSchema, fd);
    if (id) await updateBankTx(user, id, v); else await createBankTx(user, v);
    refresh();
    return { ok: true, redirectTo: `/bank?account=${v.bankAccountId}&saved=${id ? "updated" : "created"}` };
  });
}
export async function deleteBankTxAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteBankTx(user, id); refresh(); return { ok: true }; });
}
export async function moveBankTxAction(id: string, dir: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await moveBankTx(user, id, dir === "up" ? "up" : "down"); refresh(); return { ok: true }; });
}
export async function toggleClearedAction(id: string, cleared: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await setCleared(user, id, cleared === "1"); refresh(); return { ok: true }; });
}
export async function saveBankAccountAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? "") || null;
    const row = await saveBankAccount(user, id, parseForm(bankAccountSchema, fd));
    refresh();
    return { ok: true, redirectTo: `/bank?account=${row.id}&saved=account` };
  });
}
export async function saveStatementAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const v = parseForm(statementSchema, fd);
    await saveStatementBalance(user, v);
    refresh();
    return { ok: true, redirectTo: `/bank/reconcile?account=${v.bankAccountId}&saved=1` };
  });
}
export async function deleteStatementAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteStatementBalance(user, id); refresh(); return { ok: true }; });
}
