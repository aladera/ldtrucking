"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, type FormState } from "@/lib/server/action";
import { vatSchema, feeSchema, odometerSchema } from "@/lib/validation";
import { createVat, updateVat, deleteVat, createFee, updateFee, deleteFee, createOdometer, updateOdometer, deleteOdometer } from "@/lib/server/services";

const refresh = (p: string) => { revalidatePath("/"); revalidatePath(p); revalidatePath("/reports"); if (p === "/odometer") revalidatePath("/vehicles", "layout"); };

export async function saveVatAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? ""); const v = parseForm(vatSchema, fd);
    if (id) await updateVat(user, id, v); else await createVat(user, v);
    refresh("/vat"); return { ok: true, redirectTo: "/vat?saved=1" };
  });
}
export async function deleteVatAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteVat(user, id); refresh("/vat"); return { ok: true }; });
}
export async function saveFeeAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? ""); const v = parseForm(feeSchema, fd);
    if (id) await updateFee(user, id, v); else await createFee(user, v);
    refresh("/accounting-fees"); return { ok: true, redirectTo: `/accounting-fees?year=${v.year}&saved=1` };
  });
}
export async function deleteFeeAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteFee(user, id); refresh("/accounting-fees"); return { ok: true }; });
}
export async function saveOdometerAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("finance:write");
    const id = String(fd.get("id") ?? ""); const v = parseForm(odometerSchema, fd);
    if (id) await updateOdometer(user, id, v); else await createOdometer(user, v);
    refresh("/odometer"); return { ok: true, redirectTo: `/odometer?saved=1#${v.vehicle}` };
  });
}
export async function deleteOdometerAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("finance:write"); await deleteOdometer(user, id); refresh("/odometer"); return { ok: true }; });
}
