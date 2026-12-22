"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/server/auth";
import { parseForm, runAction, UserError, type FormState } from "@/lib/server/action";
import { payRatesSchema, loanSchema, payrollRunSchema, payrollItemInputSchema, fieldErrors, formToObject, remittancePaymentSchema, remittanceSetupSchema } from "@/lib/validation";
import * as P from "@/lib/server/payroll";
import * as R from "@/lib/server/remittance";
import { saveUploads, removeAttachment } from "@/lib/server/attachments";
import { getSettings, saveSettings, DEFAULT_REMITTANCE_SETUP } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { DEFAULT_PAYROLL_RATES, type PayrollRates } from "@/lib/payroll";

function refresh() { for (const p of ["/payroll", "/", "/expenses", "/monthly-summary", "/vehicle-summary", "/reports"]) revalidatePath(p, p === "/payroll" ? "layout" : "page"); }

export async function savePayRatesAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const id = String(fd.get("id") ?? "");
    if (!id) throw new UserError("Employee not found.");
    await P.savePayRates(user, id, parseForm(payRatesSchema, fd));
    refresh();
    revalidatePath("/employees", "layout");
    return { ok: true, redirectTo: `/payroll/employees/${id}?saved=1` };
  });
}

export async function saveLoanAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const id = String(fd.get("id") ?? "") || null;
    const v = parseForm(loanSchema, fd);
    await P.saveLoan(user, id, v);
    refresh();
    return { ok: true, redirectTo: `/payroll/employees/${v.employeeId}?saved=loan` };
  });
}
export async function deleteLoanAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("payroll"); await P.deleteLoan(user, id); refresh(); return { ok: true }; });
}

export async function createRunAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const run = await P.createRun(user, parseForm(payrollRunSchema, fd));
    refresh();
    return { ok: true, redirectTo: `/payroll/${run.id}` };
  });
}
export async function updateRunSettingsAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const id = String(fd.get("id"));
    await P.updateRunSettings(user, id, parseForm(payrollRunSchema, fd));
    refresh();
    return { ok: true, redirectTo: `/payroll/${id}?saved=settings` };
  });
}

/** Saves the whole attendance grid. Field names: <field>__<itemId>. */
export async function saveRunGridAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const runId = String(fd.get("runId"));
    const ids = fd.getAll("itemId").map(String);
    const rows: (z.infer<typeof payrollItemInputSchema> & { itemId: string })[] = [];
    const errors: Record<string, string> = {};
    for (const itemId of ids) {
      const raw = Object.fromEntries(["daysWorked", "trips", "otHours", "otherTaxable", "otherNonTaxable", "otherDeductions", "remarks"].map((k) => [k, String(fd.get(`${k}__${itemId}`) ?? "")]));
      const r = payrollItemInputSchema.safeParse(raw);
      if (!r.success) { for (const [k, msg] of Object.entries(fieldErrors(r.error))) errors[`${k}__${itemId}`] = msg; continue; }
      rows.push({ ...r.data, itemId });
    }
    if (Object.keys(errors).length) return { error: "Please correct the highlighted cells.", fieldErrors: errors, values: formToObject(fd) };
    await P.saveRunInputs(user, runId, rows);
    if (fd.get("_finalize") === "1") {
      const posted = await P.finalizeRun(user, runId);
      refresh();
      return { ok: true, redirectTo: `/payroll/${runId}?saved=finalized&posted=${posted}` };
    }
    refresh();
    return { ok: true, redirectTo: `/payroll/${runId}?saved=grid` };
  });
}

export async function reopenRunAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("payroll"); await P.reopenRun(user, id); refresh(); return { ok: true, redirectTo: `/payroll/${id}?saved=reopened` }; });
}
export async function deleteRunAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("payroll"); await P.deleteRun(user, id); refresh(); return { ok: true, redirectTo: "/payroll?saved=deleted" }; });
}
export async function addMissingEmployeesAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("payroll"); await P.addMissingEmployees(user, id); refresh(); return { ok: true }; });
}
export async function removeItemAction(id: string): Promise<FormState> {
  return runAction(null, async () => { const user = await requirePermission("payroll"); await P.removeItem(user, id); refresh(); return { ok: true }; });
}

const bracketsSchema = z.string().transform((s, ctx) => {
  const rows = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(/[,\s]+/).map(Number));
  if (!rows.length || rows.some((r) => r.length !== 3 || r.some((n) => !isFinite(n) || n < 0))) { ctx.addIssue({ code: "custom", message: "One bracket per line: over, fixed tax, rate (e.g. 4808, 0, 0.15)" }); return z.NEVER; }
  return rows.map(([over, base, rate]) => ({ over, base, rate })).sort((a, b) => a.over - b.over);
});
const num = (min: number, max: number) => z.coerce.number().min(min).max(max);
const ratesSchema = z.object({
  effectiveNote: z.string().max(300),
  sssEeRate: num(0, 0.5), sssErRate: num(0, 0.5), sssMinMsc: num(0, 1e6), sssMaxMsc: num(0, 1e6), sssMscStep: num(1, 1e5), sssEcLow: num(0, 1e4), sssEcHigh: num(0, 1e4), sssEcThresholdMsc: num(0, 1e6),
  phicRate: num(0, 0.5), phicFloor: num(0, 1e7), phicCeiling: num(0, 1e7),
  hdmfEeRateLow: num(0, 0.5), hdmfEeRate: num(0, 0.5), hdmfErRate: num(0, 0.5), hdmfLowThreshold: num(0, 1e6), hdmfMaxFundSalary: num(0, 1e7),
  weeklyTax: bracketsSchema, annualTax: bracketsSchema,
  thirteenthMonthExempt: num(0, 1e7), overtimeMultiplier: num(1, 5), hoursPerDay: num(1, 24),
});

export async function saveRatesAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("admin");
    if (fd.get("_reset") === "1") {
      await saveSettings({ payrollRates: DEFAULT_PAYROLL_RATES });
      await audit(db, user, "SETTINGS", "payroll_rates", null, "Reset payroll rates to the built-in 2026 defaults");
      revalidatePath("/payroll", "layout");
      return { ok: true, message: "Rates reset to the 2026 defaults." };
    }
    const v = parseForm(ratesSchema, fd);
    if (v.sssMinMsc >= v.sssMaxMsc || v.phicFloor >= v.phicCeiling) throw new UserError("Minimum must be lower than maximum.");
    const before = (await getSettings()).payrollRates;
    const rates: PayrollRates = {
      effectiveNote: v.effectiveNote,
      sss: { eeRate: v.sssEeRate, erRate: v.sssErRate, minMsc: v.sssMinMsc, maxMsc: v.sssMaxMsc, mscStep: v.sssMscStep, ecLow: v.sssEcLow, ecHigh: v.sssEcHigh, ecThresholdMsc: v.sssEcThresholdMsc },
      philhealth: { rate: v.phicRate, floor: v.phicFloor, ceiling: v.phicCeiling },
      pagibig: { eeRateLow: v.hdmfEeRateLow, eeRate: v.hdmfEeRate, erRate: v.hdmfErRate, lowThreshold: v.hdmfLowThreshold, maxFundSalary: v.hdmfMaxFundSalary },
      weeklyTax: v.weeklyTax, annualTax: v.annualTax, thirteenthMonthExempt: v.thirteenthMonthExempt, overtimeMultiplier: v.overtimeMultiplier, hoursPerDay: v.hoursPerDay,
    };
    await saveSettings({ payrollRates: rates });
    await audit(db, user, "SETTINGS", "payroll_rates", null, "Updated payroll contribution / tax rates", before, rates);
    revalidatePath("/payroll", "layout");
    return { ok: true, message: "Rates saved. Draft pay runs use them the next time they are recalculated; finalized runs keep their amounts." };
  });
}

// ------------------------------------------------------------ Government remittances
export async function markRemittancePaidAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const v = parseForm(remittancePaymentSchema, fd);
    const row = await R.markRemittancePaid(user, v.agency, v.month, v);
    await saveUploads(user, fd, "remittance", row.id);
    revalidatePath("/payroll/remittances"); revalidatePath("/");
    return { ok: true, redirectTo: `/payroll/remittances?month=${v.month}&saved=paid#${v.agency}` };
  });
}

export async function undoRemittancePaidAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("payroll");
    await R.undoRemittancePaid(user, id);
    revalidatePath("/payroll/remittances"); revalidatePath("/");
    return { ok: true };
  });
}

export async function deleteRemittanceDocAction(id: string): Promise<FormState> {
  return runAction(null, async () => {
    const user = await requirePermission("payroll");
    const [a] = await db.select().from(schema.attachments).where(eq(schema.attachments.id, id));
    if (!a || a.entityType !== "remittance") throw new UserError("Receipt not found.");
    await removeAttachment(user, id);
    revalidatePath("/payroll/remittances");
    return { ok: true };
  });
}

export async function saveRemittanceSetupAction(_: FormState, fd: FormData): Promise<FormState> {
  return runAction(fd, async () => {
    const user = await requirePermission("payroll");
    const v = parseForm(remittanceSetupSchema, fd);
    await R.saveRemittanceSetup(user, {
      SSS: { employerNo: v.sssEmployerNo, portalUrl: v.sssPortalUrl || DEFAULT_REMITTANCE_SETUP.SSS.portalUrl, dueDay: v.sssDueDay },
      PHILHEALTH: { employerNo: v.philhealthEmployerNo, portalUrl: v.philhealthPortalUrl || DEFAULT_REMITTANCE_SETUP.PHILHEALTH.portalUrl, dueDay: v.philhealthDueDay },
      PAGIBIG: { employerNo: v.pagibigEmployerNo, portalUrl: v.pagibigPortalUrl || DEFAULT_REMITTANCE_SETUP.PAGIBIG.portalUrl, dueDay: v.pagibigDueDay },
    });
    revalidatePath("/payroll/remittances"); revalidatePath("/");
    return { ok: true, redirectTo: `/payroll/remittances?month=${String(fd.get("month") ?? "")}&saved=setup` };
  });
}
