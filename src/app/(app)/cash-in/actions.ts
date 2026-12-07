"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, type FormState } from "@/lib/server/action";
import { cashInSchema, formToObject, zDate, zMoneyOpt, zText, zTextOpt } from "@/lib/validation";
import { createCashIn, updateCashIn, deleteCashIn, recordDeposit, DuplicateError } from "@/lib/server/services";
import { saveUploads, removeAttachment, purgeFiles } from "@/lib/server/attachments";

function refresh() { for (const p of ["/", "/cash-in", "/bank", "/monthly-summary", "/reports"]) revalidatePath(p); }

export async function saveCashInAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? "");
    const v = parseForm(cashInSchema, fd);
    try {
      const row = id ? await updateCashIn(user, id, v) : await createCashIn(user, v);
      await saveUploads(user, fd, "cash_in", row.id);
    } catch (e) {
      if (e instanceof DuplicateError) return { error: "Possible duplicate collection — please confirm.", duplicates: e.matches, values: formToObject(fd) };
      throw e;
    }
    refresh();
    return { ok: true, redirectTo: `/cash-in?saved=${id ? "updated" : "created"}` };
  });
}

export async function deleteCashInAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("finance:write");
    const r = await deleteCashIn(user, id);
    await purgeFiles(r.attachmentKeys);
    refresh();
    return { ok: true, redirectTo: "/cash-in?saved=deleted" };
  });
}

const depositSchema = z.object({ cashInId: zText(32), bankAccountId: zText(32, "Bank account"), date: zDate("Deposit date"), amount: zMoneyOpt(), referenceNo: zTextOpt(80) });

export async function recordDepositAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const v = parseForm(depositSchema, fd);
    await recordDeposit(user, v.cashInId, v);
    refresh();
    return { ok: true, message: "Deposit recorded in the bank ledger.", redirectTo: `/cash-in/${v.cashInId}?saved=deposit` };
  });
}

export async function deleteCashInAttachmentAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await removeAttachment(user, id); revalidatePath("/cash-in"); return { ok: true }; });
}
