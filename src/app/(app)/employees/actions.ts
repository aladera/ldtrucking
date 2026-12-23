"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, UserError, type FormState } from "@/lib/server/action";
import { employeeProfileSchema, employeePaySchema } from "@/lib/validation";
import { can } from "@/lib/permissions";
import { saveEmployeeProfile } from "@/lib/server/employees";
import { saveUploads, removeAttachment } from "@/lib/server/attachments";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

function refresh() { for (const p of ["/employees", "/payroll", "/"]) revalidatePath(p, "layout"); }

export async function saveEmployeeProfileAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("employees");
    const id = String(fd.get("id") ?? "") || null;
    // Pay fields are on the form only for users who may see payroll; ignore them from anyone else.
    const pay = fd.get("_pay") === "1" && can(user.role, "payroll") ? parseForm(employeePaySchema, fd) : undefined;
    const row = await saveEmployeeProfile(user, id, parseForm(employeeProfileSchema, fd), pay);
    refresh();
    return { ok: true, redirectTo: `/employees/${row.id}?saved=${id ? "1" : "new"}` };
  });
}

export async function uploadEmployeeDocsAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("employees");
    const id = String(fd.get("id") ?? "");
    const [e] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.id, id));
    if (!e) throw new UserError("Employee not found.");
    const n = await saveUploads(user, fd, "employee", id);
    if (!n) throw new UserError("Choose at least one file to upload.");
    refresh();
    return { ok: true, redirectTo: `/employees/${id}?saved=docs#documents` };
  });
}

export async function deleteEmployeeDocAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("employees");
    const [a] = await db.select().from(schema.attachments).where(eq(schema.attachments.id, id));
    if (!a || a.entityType !== "employee") throw new UserError("Document not found.");
    await removeAttachment(user, id);
    refresh();
    return { ok: true };
  });
}
