// Employees module: the employee record (personal details, employment, government
// numbers, licenses and clearances, documents). Pay rates are handled in payroll.ts.
import { and, asc, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { todayISO } from "@/lib/dates";
import { audit } from "./audit";
import { UserError } from "./action";
import type { CurrentUser } from "./auth";
import type { z } from "zod";
import type { employeeProfileSchema, employeePaySchema } from "@/lib/validation";
import { centsToDb } from "@/lib/money";

type Actor = Pick<CurrentUser, "id" | "name">;
const E = schema.employees;
export type EmployeeRow = typeof E.$inferSelect;

export interface EmployeeFilters { q?: string; status?: "active" | "inactive" | "all"; position?: string }

export async function listEmployeeProfiles(f: EmployeeFilters = {}) {
  const where: SQL[] = [];
  if (f.status === "active" || !f.status) where.push(eq(E.active, true));
  if (f.status === "inactive") where.push(eq(E.active, false));
  if (f.position) where.push(eq(E.position, f.position));
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    where.push(or(ilike(E.name, like), ilike(E.nickname, like), ilike(E.employeeNo, like), ilike(E.mobile, like), ilike(E.licenseNo, like))!);
  }
  return db.select().from(E).where(where.length ? and(...where) : undefined).orderBy(desc(E.active), asc(E.name));
}

export async function employeeCounts() {
  const rows = await db.select({ active: E.active, position: E.position }).from(E);
  const active = rows.filter((r) => r.active);
  const byPosition: Record<string, number> = {};
  for (const r of active) byPosition[r.position] = (byPosition[r.position] ?? 0) + 1;
  return { active: active.length, inactive: rows.length - active.length, byPosition };
}

type ProfileInput = z.infer<typeof employeeProfileSchema>;
type PayInput = z.infer<typeof employeePaySchema>;

/** Saves the employee record. `pay` is given only when the user may edit pay (payroll permission). */
export async function saveEmployeeProfile(user: Actor, id: string | null, v: ProfileInput, pay?: PayInput) {
  const payVals = pay && { dailyRate: centsToDb(pay.dailyRate ?? 0), tripRate: centsToDb(pay.tripRate ?? 0), otHourlyRate: pay.otHourlyRate == null ? null : centsToDb(pay.otHourlyRate), isMinimumWageEarner: pay.isMinimumWageEarner };
  // Someone with a separation date that has already passed is no longer active.
  const vals = { ...v, ...payVals, active: v.dateSeparated && v.dateSeparated <= todayISO() ? false : v.active };
  return db.transaction(async (tx) => {
    if (vals.employeeNo) {
      const dup = await tx.select({ id: E.id, name: E.name }).from(E).where(eq(E.employeeNo, vals.employeeNo));
      const other = dup.find((d) => d.id !== id);
      if (other) throw new UserError(`Employee no. ${vals.employeeNo} is already used by ${other.name}.`);
    }
    if (id) {
      const [before] = await tx.select().from(E).where(eq(E.id, id));
      if (!before) throw new UserError("Employee not found.");
      const [after] = await tx.update(E).set({ ...vals, updatedById: user.id }).where(eq(E.id, id)).returning();
      const payNote = payVals && (before.dailyRate !== after.dailyRate || before.tripRate !== after.tripRate || before.otHourlyRate !== after.otHourlyRate || before.isMinimumWageEarner !== after.isMinimumWageEarner) ? ` — pay ₱${after.dailyRate}/day, ₱${after.tripRate}/trip` : "";
      const note = before.active && !after.active ? ` — marked inactive${after.dateSeparated ? ` (separated ${after.dateSeparated})` : ""}` : !before.active && after.active ? " — reactivated" : "";
      await audit(tx, user, "UPDATE", "employee", id, `Updated employee record of ${v.name}${note}${payNote}`, before, after);
      return after;
    }
    const [row] = await tx.insert(E).values({ dailyRate: "0", tripRate: "0", ...vals, createdById: user.id, updatedById: user.id }).returning();
    await audit(tx, user, "CREATE", "employee", row.id, `Added employee ${v.name} (${v.position})${payVals && (row.dailyRate !== "0.00" || row.tripRate !== "0.00") ? ` — pay ₱${row.dailyRate}/day, ₱${row.tripRate}/trip` : ""}`, undefined, row);
    return row;
  });
}
