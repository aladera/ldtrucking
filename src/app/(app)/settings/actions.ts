"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission, hashPassword } from "@/lib/server/auth";
import { parseForm, runAction, UserError, type FormState } from "@/lib/server/action";
import { settingsSchema, userSchema, categorySchema } from "@/lib/validation";
import { getSettings, saveSettings } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";

export async function saveSettingsAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("admin");
    const v = parseForm(settingsSchema, fd);
    const before = await getSettings();
    await saveSettings({ ...v, defaultClient: v.defaultClient ?? "" });
    await audit(db, user, "SETTINGS", "settings", null, "Updated system settings", before, v);
    revalidatePath("/", "layout");
    return { ok: true, message: "Settings saved." };
  });
}

export async function setDataViewAction(view: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("admin");
    const v = view === "demo" ? "demo" : "company";
    await saveSettings({ dataView: v });
    await audit(db, user, "SETTINGS", "settings", null, `Switched data view to ${v === "demo" ? "DEMO data" : "company data"}`);
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function deleteDemoDataAction(): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("admin");
    await db.transaction(async (tx) => {
      await tx.delete(schema.bankTransactions).where(eq(schema.bankTransactions.source, "DEMO"));
      await tx.delete(schema.cashIns).where(eq(schema.cashIns.source, "DEMO"));
      await tx.delete(schema.expenses).where(eq(schema.expenses.source, "DEMO"));
      await tx.delete(schema.budgetEntries).where(eq(schema.budgetEntries.source, "DEMO"));
      await tx.delete(schema.vatPayments).where(eq(schema.vatPayments.source, "DEMO"));
      await tx.delete(schema.accountingFees).where(eq(schema.accountingFees.source, "DEMO"));
      await tx.delete(schema.odometerReadings).where(eq(schema.odometerReadings.source, "DEMO"));
      const demoAccts = await tx.select({ id: schema.bankAccounts.id }).from(schema.bankAccounts).where(sql`${schema.bankAccounts.name} like '[DEMO]%'`);
      for (const a of demoAccts) { await tx.delete(schema.bankStatementBalances).where(eq(schema.bankStatementBalances.bankAccountId, a.id)); await tx.delete(schema.bankAccounts).where(eq(schema.bankAccounts.id, a.id)); }
      await audit(tx, user, "DELETE", "demo", null, "Deleted all demo records");
    });
    await saveSettings({ dataView: "company" });
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function saveUserAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const admin = await requirePermission("admin");
    const id = String(fd.get("id") ?? "");
    const v = parseForm(userSchema, fd);
    const [dup] = await db.select().from(schema.users).where(and(eq(schema.users.email, v.email), id ? ne(schema.users.id, id) : undefined));
    if (dup) throw new UserError("Another user already has this email.");
    if (id) {
      const [before] = await db.select().from(schema.users).where(eq(schema.users.id, id));
      if (!before) throw new UserError("User not found.");
      if (id === admin.id && (v.role !== "ADMIN" || !v.active)) throw new UserError("You cannot remove your own administrator access or deactivate yourself.");
      const patch: Record<string, unknown> = { name: v.name, email: v.email, role: v.role, active: v.active };
      if (v.password) patch.passwordHash = await hashPassword(v.password);
      await db.update(schema.users).set(patch).where(eq(schema.users.id, id));
      await audit(db, admin, "UPDATE", "user", id, `Updated user ${v.email} (role ${v.role}${v.active ? "" : ", deactivated"}${v.password ? ", password reset" : ""})`,
        { name: before.name, email: before.email, role: before.role, active: before.active }, { name: v.name, email: v.email, role: v.role, active: v.active });
    } else {
      if (!v.password) throw new UserError("Set an initial password (at least 10 characters).");
      const [u] = await db.insert(schema.users).values({ name: v.name, email: v.email, role: v.role, active: v.active, passwordHash: await hashPassword(v.password) }).returning();
      await audit(db, admin, "CREATE", "user", u.id, `Created user ${v.email} (${v.role})`);
    }
    revalidatePath("/settings/users");
    return { ok: true, redirectTo: "/settings/users?saved=1" };
  });
}

export async function saveCategoryAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const admin = await requirePermission("admin");
    const id = String(fd.get("id") ?? "");
    const v = parseForm(categorySchema, fd);
    if (id) {
      const [before] = await db.select().from(schema.expenseCategories).where(eq(schema.expenseCategories.id, id));
      await db.update(schema.expenseCategories).set(v).where(eq(schema.expenseCategories.id, id));
      await audit(db, admin, "UPDATE", "category", id, `Updated category ${v.name}${v.active ? "" : " (deactivated)"}`, before, v);
    } else {
      const [c] = await db.insert(schema.expenseCategories).values(v).returning();
      await audit(db, admin, "CREATE", "category", c.id, `Added category ${v.name}`);
    }
    revalidatePath("/settings/categories");
    return { ok: true, redirectTo: "/settings/categories?saved=1" };
  });
}
