import { cache } from "react";
import { db, schema } from "@/db";
import { eq, sql } from "drizzle-orm";
import { DEFAULT_PAYROLL_RATES, type PayrollRates } from "@/lib/payroll";

export interface AppSettings {
  companyName: string;
  /** "company" = real (manual + imported) records only; "demo" = demo records only */
  dataView: "company" | "demo";
  /** Default days after a billing period ends before a collection is due */
  collectionTermDays: number;
  /** An expense is "unusually high" above this multiple of its category's median */
  unusualMultiplier: number;
  /** Odometer jump (km) above which a reading is flagged */
  odometerLargeJumpKm: number;
  /** Vehicles page flags a truck when its km/L falls this many percent below its previous 3 months */
  fuelEfficiencyDropPct: number;
  /** Days before a VAT due date to start reminding */
  vatReminderDays: number;
  /** Budget beginning balance (centavos) and its date */
  budgetBeginningBalance: number;
  budgetBeginningDate: string | null;
  defaultClient: string;
  paymentMethods: string[];
  /** Government contribution & withholding tax tables used by Payroll */
  payrollRates: PayrollRates;
  /** Employer numbers, portal links and due days for SSS / PhilHealth / Pag-IBIG remittances */
  remittanceSetup: RemittanceSetup;
}

export interface AgencySetup { employerNo: string; portalUrl: string; /** day of the following month; null = not set */ dueDay: number | null }
export interface RemittanceSetup { SSS: AgencySetup; PHILHEALTH: AgencySetup; PAGIBIG: AgencySetup }
export const DEFAULT_REMITTANCE_SETUP: RemittanceSetup = {
  SSS: { employerNo: "", portalUrl: "https://www.sss.gov.ph/", dueDay: null },
  PHILHEALTH: { employerNo: "", portalUrl: "https://eprs01.philhealth.gov.ph/", dueDay: null },
  PAGIBIG: { employerNo: "", portalUrl: "https://www.pagibigfundservices.com/", dueDay: null },
};

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: "LD Trucking Services",
  dataView: "company",
  collectionTermDays: 45,
  unusualMultiplier: 2.5,
  odometerLargeJumpKm: 3000,
  fuelEfficiencyDropPct: 10,
  vatReminderDays: 30,
  budgetBeginningBalance: 0,
  budgetBeginningDate: null,
  defaultClient: "",
  paymentMethods: ["Cash", "Check", "Bank Transfer", "GCash", "Fleet Card", "Credit Card", "Other"],
  payrollRates: DEFAULT_PAYROLL_RATES,
  remittanceSetup: DEFAULT_REMITTANCE_SETUP,
};

/** Read once per request (React cache): many queries consult the settings, e.g. the data view filter. */
export const getSettings = cache(async function getSettings(): Promise<AppSettings> {
  const rows = await db.select().from(schema.settings);
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out as unknown as AppSettings;
});

export async function saveSettings(patch: Partial<AppSettings>, tx: Pick<typeof db, "insert" | "delete"> = db) {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS) || value === undefined) continue;
    if (value === null) { await tx.delete(schema.settings).where(eq(schema.settings.key, key)); continue; } // back to default
    await tx.insert(schema.settings).values({ key, value: value as never })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: value as never, updatedAt: sql`now()` } });
  }
}
