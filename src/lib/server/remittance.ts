// Payroll → Contributions & remittances: what to remit per agency each month, payment records,
// the employee list for the agency portal, and due-date reminders.
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMonths, monthKey } from "@/lib/dates";
import { centsToDb, toCents } from "@/lib/money";
import { AGENCIES, agencyDef, remitState, remittanceDueDate, type AgencyKey } from "@/lib/remittance";
import { remittances } from "./payroll";
import { getSettings, saveSettings, type RemittanceSetup } from "./settings";
import { audit } from "./audit";
import { UserError } from "./action";
import { purgeFiles } from "./attachments";
import type { CurrentUser } from "./auth";

type Actor = Pick<CurrentUser, "id" | "name">;
const RP = schema.remittancePayments;
type Row = Awaited<ReturnType<typeof remittances>>["rows"][number];

/** Employee / employer share columns per agency (amounts in centavos). */
function shares(agency: AgencyKey, r: Row) {
  const n = (k: string) => Number(r[k] ?? 0);
  if (agency === "SSS") return { ee: n("sssEe"), er: n("sssEr"), ec: n("ec") };
  if (agency === "PHILHEALTH") return { ee: n("phicEe"), er: n("phicEr"), ec: 0 };
  return { ee: n("hdmfEe"), er: n("hdmfEr"), ec: 0 };
}

export function agencyLines(agency: AgencyKey, rows: Row[]) {
  const field = agencyDef(agency).numberField;
  return rows.map((r) => {
    const s = shares(agency, r);
    return { name: String(r.name), number: (r[field] as string | null) ?? null, ...s, total: s.ee + s.er + s.ec };
  }).filter((l) => l.total > 0);
}

export async function remittanceBoard(month: string, today: string) {
  const [r, s, paid] = await Promise.all([remittances(month), getSettings(), db.select().from(RP).where(eq(RP.month, month))]);
  return AGENCIES.map((a) => {
    const lines = agencyLines(a.key, r.rows);
    const ee = lines.reduce((t, l) => t + l.ee, 0), er = lines.reduce((t, l) => t + l.er + l.ec, 0);
    const setup = s.remittanceSetup[a.key];
    const payment = paid.find((p) => p.agency === a.key) ?? null;
    const due = remittanceDueDate(month, setup.dueDay);
    return {
      ...a, setup, ee, er, total: ee + er, employees: lines.length, missingNumbers: lines.filter((l) => !l.number).map((l) => l.name),
      due, payment, state: remitState(ee + er, !!payment, due, today),
    };
  });
}

/** Unpaid remittances for the last three months that are overdue or due within a week (for the Dashboard). */
export async function remittanceAlerts(today: string) {
  const out: { key: AgencyKey; agency: string; month: string; due: string; total: number; state: "overdue" | "due-soon" }[] = [];
  for (let k = 1; k <= 3; k++) {
    const month = monthKey(addMonths(`${today.slice(0, 7)}-01`, -k));
    for (const b of await remittanceBoard(month, today)) {
      if ((b.state === "overdue" || b.state === "due-soon") && b.due) out.push({ key: b.key, agency: b.label, month, due: b.due, total: b.total, state: b.state });
    }
  }
  return out;
}

export interface PaymentInput { amount: number; paidOn: string; referenceNo: string | null; notes: string | null }

export async function markRemittancePaid(user: Actor, agency: AgencyKey, month: string, v: PaymentInput) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(RP).where(and(eq(RP.agency, agency), eq(RP.month, month)));
    const vals = { amount: centsToDb(v.amount), paidOn: v.paidOn, referenceNo: v.referenceNo, notes: v.notes, updatedById: user.id };
    const label = `${agencyDef(agency).label} remittance for ${month}`;
    if (before) {
      const [after] = await tx.update(RP).set(vals).where(eq(RP.id, before.id)).returning();
      await audit(tx, user, "UPDATE", "remittance", before.id, `Updated payment of ${label}`, before, after);
      return after;
    }
    const [row] = await tx.insert(RP).values({ agency, month, ...vals, createdById: user.id }).returning();
    await audit(tx, user, "CREATE", "remittance", row.id, `Marked ${label} as paid (₱${vals.amount}${v.referenceNo ? `, ref ${v.referenceNo}` : ""})`, undefined, row);
    return row;
  });
}

export async function undoRemittancePaid(user: Actor, id: string) {
  const keys = await db.transaction(async (tx) => {
    const [row] = await tx.delete(RP).where(eq(RP.id, id)).returning();
    if (!row) throw new UserError("Payment record not found.");
    const files = await tx.delete(schema.attachments).where(and(eq(schema.attachments.entityType, "remittance"), eq(schema.attachments.entityId, id))).returning();
    await audit(tx, user, "DELETE", "remittance", id, `Removed payment record of ${agencyDef(row.agency as AgencyKey).label} remittance for ${row.month}`, row, undefined);
    return files.map((f) => f.storageKey);
  });
  await purgeFiles(keys);
}

export async function saveRemittanceSetup(user: Actor, setup: RemittanceSetup) {
  await db.transaction(async (tx) => {
    await saveSettings({ remittanceSetup: setup }, tx);
    await audit(tx, user, "UPDATE", "settings", "remittanceSetup", "Updated remittance setup (employer numbers, portal links, due days)", undefined, setup);
  });
}

export const paidAmount = (p: { amount: string }) => toCents(p.amount);
