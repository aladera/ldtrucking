// Input validation for every form. Money is validated and converted to centavos here,
// so the rest of the server code never sees unvalidated strings.
import { z } from "zod";
import { parseMoneyInput } from "./money";
import { isISODate } from "./dates";

const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v);

export const zText = (max = 300, label = "This field") => z.preprocess(blankToUndef, z.string({ required_error: `${label} is required` }).max(max, `Maximum ${max} characters`));
export const zTextOpt = (max = 300) => z.preprocess(blankToUndef, z.string().max(max, `Maximum ${max} characters`).optional()).transform((v) => v ?? null);
export const zDate = (label = "Date") => z.preprocess(blankToUndef, z.string({ required_error: `${label} is required` }).refine(isISODate, "Enter a valid date"));
export const zDateOpt = () => z.preprocess(blankToUndef, z.string().refine(isISODate, "Enter a valid date").optional()).transform((v) => v ?? null);

const moneyBase = (allowNegative: boolean) =>
  z.preprocess(blankToUndef, z.string().optional()).transform((v, ctx) => {
    if (v === undefined) return null;
    const c = parseMoneyInput(v);
    if (c === null) { ctx.addIssue({ code: "custom", message: "Enter an amount like 1234.50" }); return z.NEVER; }
    if (!allowNegative && c < 0) { ctx.addIssue({ code: "custom", message: "Amount cannot be negative" }); return z.NEVER; }
    if (Math.abs(c) > 99_999_999_999) { ctx.addIssue({ code: "custom", message: "Amount is too large" }); return z.NEVER; }
    return c;
  });
export const zMoneyOpt = (allowNegative = false) => moneyBase(allowNegative);
export const zMoney = (label = "Amount", allowNegative = false) =>
  moneyBase(allowNegative).refine((v) => v !== null, `${label} is required`).transform((v) => v as number);
export const zMoneyPositive = (label = "Amount") => zMoney(label).refine((v) => v > 0, `${label} must be greater than zero`);

export const zIntOpt = (min = 0, max = 9_999_999) =>
  z.preprocess(blankToUndef, z.coerce.number().int("Whole numbers only").min(min).max(max).optional()).transform((v) => v ?? null);
export const zBool = () => z.preprocess((v) => v === "on" || v === "true" || v === "1" || v === "yes" || v === true, z.boolean());

export const VEHICLE_ASSIGNMENT = z.enum(["NFS", "NEP", "NIG", "SHARED"], { errorMap: () => ({ message: "Choose a vehicle" }) });
export const VEHICLE = z.enum(["NFS", "NEP", "NIG"], { errorMap: () => ({ message: "Choose a vehicle" }) });

export const expenseSchema = z.object({
  date: zDate("Transaction date"),
  description: zText(300, "Description"),
  vehicle: VEHICLE_ASSIGNMENT,
  categoryId: zText(32, "Category"),
  originalCategory: zTextOpt(120),
  amount: zMoneyPositive("Amount"),
  odometer: zIntOpt(0, 5_000_000),
  liters: z.preprocess(blankToUndef, z.coerce.number({ invalid_type_error: "Enter liters as a number" }).positive("Must be more than 0").max(10_000, "Too large").optional()).transform((v) => (v === undefined ? null : Math.round(v * 100) / 100)),
  /** Ticked when the person confirms an odometer reading lower than the previous one */
  confirmOdometer: zBool(),
  paymentMethod: zTextOpt(60),
  referenceNo: zTextOpt(80),
  remarks: zTextOpt(2000),
});

export const cashInSchema = z.object({
  date: zDateOpt(),
  billingPeriod: zTextOpt(80),
  periodStart: zDateOpt(),
  periodEnd: zDateOpt(),
  client: zText(160, "Client / source"),
  category: z.enum(["CUSTOMER_BILLING", "CHECK_DEPOSIT", "CASH_DEPOSIT", "BANK_TRANSFER", "OTHER_INCOME", "CAPITAL_ALLOCATION", "REFUND"]),
  description: zTextOpt(300),
  referenceNo: zTextOpt(80),
  billedAmount: zMoneyOpt(),
  grossAmount: zMoneyOpt(),
  taxAmount: zMoneyOpt(),
  netAmount: zMoneyOpt(),
  expectedCollectionDate: zDateOpt(),
  depositDate: zDateOpt(),
  bankAccountId: zTextOpt(32),
  paymentMethod: zTextOpt(60),
  remarks: zTextOpt(2000),
  excluded: zBool(),
  excludedReason: zTextOpt(500),
  confirmDuplicate: zBool(),
}).superRefine((v, ctx) => {
  const net = v.netAmount ?? 0, gross = v.grossAmount ?? 0, tax = v.taxAmount ?? 0;
  if (gross && net && tax && gross - tax !== net) ctx.addIssue({ code: "custom", path: ["netAmount"], message: "Net must equal Gross − Tax" });
  if ((net > 0 || gross > 0) && !v.date) ctx.addIssue({ code: "custom", path: ["date"], message: "Enter the date the money was received" });
  if (v.periodStart && v.periodEnd && v.periodStart > v.periodEnd) ctx.addIssue({ code: "custom", path: ["periodEnd"], message: "Period end is before period start" });
  if (v.depositDate && v.date && v.depositDate < v.date) ctx.addIssue({ code: "custom", path: ["depositDate"], message: "Deposit date is before the collection date" });
  if (v.excluded && !v.excludedReason) ctx.addIssue({ code: "custom", path: ["excludedReason"], message: "Say why this collection is excluded" });
});

export const bankTxSchema = z.object({
  bankAccountId: zText(32, "Bank account"),
  date: zDate(),
  checkAmount: zMoneyOpt(),
  cashOut: zMoneyOpt(),
  cashIn: zMoneyOpt(),
  affectsBalance: z.enum(["yes", "no"]).transform((v) => v === "yes"),
  description: zText(300, "Description"),
  referenceNo: zTextOpt(80),
  remarks: zTextOpt(2000),
  cleared: zBool(),
  clearedDate: zDateOpt(),
  cashInId: zTextOpt(32),
}).superRefine((v, ctx) => {
  if (!v.cashOut && !v.cashIn && !v.checkAmount) ctx.addIssue({ code: "custom", path: ["cashOut"], message: "Enter a Cash Out, Cash In or Check amount" });
});

export const bankAccountSchema = z.object({
  name: zText(120, "Account name"),
  bankName: zTextOpt(120),
  accountNoLast4: z.preprocess(blankToUndef, z.string().regex(/^\d{4}$/, "Last 4 digits only").optional()).transform((v) => v ?? null),
  openingBalance: zMoney("Beginning balance", true),
  openingDate: zDate("Beginning balance date"),
});

export const statementSchema = z.object({
  bankAccountId: zText(32),
  date: zDate("Statement date"),
  balance: zMoney("Statement balance", true),
  notes: zTextOpt(500),
});

export const budgetEntrySchema = z.object({
  date: zDate(),
  type: z.enum(["ALLOCATION", "WEEKLY_EXPENSE", "ADJUSTMENT"]),
  amount: zMoney("Amount", true),
  dateCoverage: zTextOpt(120),
  coverageStart: zDateOpt(),
  coverageEnd: zDateOpt(),
  statedBalance: zMoneyOpt(true),
  remarks: zTextOpt(2000),
}).superRefine((v, ctx) => {
  if (v.type !== "ADJUSTMENT" && v.amount <= 0) ctx.addIssue({ code: "custom", path: ["amount"], message: "Amount must be greater than zero" });
  if (v.coverageStart && v.coverageEnd && v.coverageStart > v.coverageEnd) ctx.addIssue({ code: "custom", path: ["coverageEnd"], message: "Coverage end is before start" });
});

export const budgetBeginningSchema = z.object({
  budgetBeginningBalance: zMoney("Beginning balance", true),
  budgetBeginningDate: zDate("Beginning date"),
});

export const vatSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  quarter: z.coerce.number().int().min(1).max(4),
  dueDate: zDate("Due date"),
  payable: zMoneyOpt(),
  remitted: zMoneyOpt(),
  paymentDate: zDateOpt(),
  notes: zTextOpt(1000),
}).superRefine((v, ctx) => {
  if (v.remitted && !v.paymentDate) ctx.addIssue({ code: "custom", path: ["paymentDate"], message: "Enter the payment date" });
});

export const feeSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  feeAmount: zMoneyOpt(),
  paid: zBool(),
  paymentDate: zDateOpt(),
  notes: zTextOpt(1000),
}).superRefine((v, ctx) => {
  if (v.paid && v.feeAmount === null) ctx.addIssue({ code: "custom", path: ["feeAmount"], message: "Enter the fee amount" });
});

export const odometerSchema = z.object({
  vehicle: VEHICLE,
  date: zDate("Reading date"),
  reading: zIntOpt(0, 5_000_000),
  notes: zTextOpt(500),
});

export const userSchema = z.object({
  name: zText(120, "Name"),
  email: z.preprocess(blankToUndef, z.string({ required_error: "Email is required" }).email("Enter a valid email")).transform((v) => v.toLowerCase()),
  role: z.enum(["ADMIN", "FINANCE", "ENCODER", "VIEWER"]),
  active: zBool(),
  password: z.preprocess(blankToUndef, z.string().min(10, "At least 10 characters").max(200).optional()),
});

export const categorySchema = z.object({
  name: zText(80, "Category name"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(100),
  active: zBool(),
});

export const settingsSchema = z.object({
  companyName: zText(120, "Company name"),
  collectionTermDays: z.coerce.number().int().min(0).max(365),
  unusualMultiplier: z.coerce.number().min(1.1).max(20),
  odometerLargeJumpKm: z.coerce.number().int().min(50).max(100000),
  vatReminderDays: z.coerce.number().int().min(0).max(120),
  defaultClient: zTextOpt(160),
});

/** Turn FormData into a plain object (first value per key). */
export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !(k in o)) o[k] = v;
  return o;
}

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) { const k = String(i.path[0] ?? "_"); if (!out[k]) out[k] = i.message; }
  return out;
}

// ------------------------------------------------------------------ Payroll
// Employee record (Employees module). Pay fields on the same form are parsed with employeePaySchema.
export const employeeProfileSchema = z.object({
  employeeNo: zTextOpt(30),
  name: zText(160, "Name"),
  nickname: zTextOpt(60),
  position: zText(80, "Position"),
  vehicle: VEHICLE_ASSIGNMENT,
  employmentType: zTextOpt(30),
  hireDate: zDateOpt(),
  active: zBool(),
  dateSeparated: zDateOpt(),
  separationReason: zTextOpt(200),
  birthDate: zDateOpt(),
  sex: zTextOpt(10),
  civilStatus: zTextOpt(20),
  mobile: zTextOpt(30),
  email: z.preprocess(blankToUndef, z.string().max(160).email("Enter a valid email").optional()).transform((v) => v ?? null),
  address: zTextOpt(500),
  emergencyName: zTextOpt(160),
  emergencyRelationship: zTextOpt(60),
  emergencyPhone: zTextOpt(30),
  sssNo: zTextOpt(20),
  philhealthNo: zTextOpt(20),
  pagibigNo: zTextOpt(20),
  tin: zTextOpt(20),
  licenseNo: zTextOpt(30),
  licenseType: zTextOpt(30),
  licenseRestrictions: zTextOpt(60),
  licenseExpiry: zDateOpt(),
  nbiExpiry: zDateOpt(),
  drugTestExpiry: zDateOpt(),
  medicalExpiry: zDateOpt(),
  remarks: zTextOpt(1000),
}).superRefine((v, ctx) => {
  if (v.dateSeparated && v.hireDate && v.dateSeparated < v.hireDate) ctx.addIssue({ code: "custom", path: ["dateSeparated"], message: "Cannot be before the date hired" });
  if (v.birthDate && v.birthDate > new Date().toISOString().slice(0, 10)) ctx.addIssue({ code: "custom", path: ["birthDate"], message: "Cannot be in the future" });
});

export const payRatesSchema = z.object({
  dailyRate: zMoneyOpt(),
  tripRate: zMoneyOpt(),
  otHourlyRate: zMoneyOpt(),
  isMinimumWageEarner: zBool(),
}).refine((v) => (v.dailyRate ?? 0) > 0 || (v.tripRate ?? 0) > 0, { path: ["dailyRate"], message: "Enter a daily rate or a trip rate" });

/** Pay section of the employee form: everything optional (blank = not yet on payroll). */
export const employeePaySchema = z.object({
  dailyRate: zMoneyOpt(),
  tripRate: zMoneyOpt(),
  otHourlyRate: zMoneyOpt(),
  isMinimumWageEarner: zBool(),
});

/** Profile + pay rates in one go (used by imports and tests). */
export const employeeSchema = z.object({
  employeeNo: zTextOpt(30),
  name: zText(160, "Name"),
  position: zText(80, "Position"),
  vehicle: VEHICLE_ASSIGNMENT,
  dailyRate: zMoneyPositive("Daily rate"),
  tripRate: zMoneyOpt(),
  otHourlyRate: zMoneyOpt(),
  isMinimumWageEarner: zBool(),
  sssNo: zTextOpt(20),
  philhealthNo: zTextOpt(20),
  pagibigNo: zTextOpt(20),
  tin: zTextOpt(20),
  hireDate: zDateOpt(),
  active: zBool(),
  remarks: zTextOpt(1000),
});

export const loanSchema = z.object({
  employeeId: zText(32),
  type: z.enum(["CASH_ADVANCE", "SSS_LOAN", "PAGIBIG_LOAN", "OTHER"]),
  description: zTextOpt(200),
  principal: zMoneyPositive("Amount"),
  deductionPerRun: zMoneyPositive("Deduction per pay run"),
  startDate: zDate("Start deducting from"),
  active: zBool(),
});

export const payrollRunSchema = z.object({
  periodStart: zDate("Period start"),
  periodEnd: zDate("Period end"),
  payDate: zDate("Pay date"),
  deductContributions: zBool(),
  includeThirteenth: zBool(),
  notes: zTextOpt(1000),
}).superRefine((v, ctx) => {
  if (v.periodStart > v.periodEnd) ctx.addIssue({ code: "custom", path: ["periodEnd"], message: "Period end is before period start" });
  if (v.payDate < v.periodStart) ctx.addIssue({ code: "custom", path: ["payDate"], message: "Pay date is before the period starts" });
});

const zNum = (max: number, label: string, decimals = 2) => z.preprocess(blankToUndef, z.coerce.number({ invalid_type_error: `${label}: numbers only` })
  .min(0, `${label} cannot be negative`).max(max, `${label} is too large`)
  .refine((n) => Math.round(n * 10 ** decimals) === n * 10 ** decimals || Math.abs(Math.round(n * 10 ** decimals) - n * 10 ** decimals) < 1e-6, `${label}: up to ${decimals} decimals`).optional())
  .transform((v) => v ?? 0);

export const payrollItemInputSchema = z.object({
  daysWorked: zNum(7, "Days worked"),
  trips: zNum(100, "Trips", 0),
  otHours: zNum(200, "OT hours"),
  otherTaxable: zMoneyOpt().transform((v) => v ?? 0),
  otherNonTaxable: zMoneyOpt().transform((v) => v ?? 0),
  otherDeductions: zMoneyOpt().transform((v) => v ?? 0),
  remarks: zTextOpt(300),
});

// Government remittances (Payroll → Contributions & remittances)
export const remittancePaymentSchema = z.object({
  agency: z.enum(["SSS", "PHILHEALTH", "PAGIBIG"]),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Invalid month"),
  amount: zMoneyPositive("Amount paid"),
  paidOn: zDate("Date paid"),
  referenceNo: zTextOpt(60),
  notes: zTextOpt(500),
});

const portalUrl = z.preprocess(blankToUndef, z.string().max(300).regex(/^https:\/\/[^\s"'<>]+$/i, "Enter a full https:// link").optional()).transform((v) => v ?? "");
const dueDay = z.preprocess(blankToUndef, z.coerce.number().int("Whole day only").min(1, "1–31").max(31, "1–31").optional()).transform((v) => v ?? null);
const employerNo = z.preprocess(blankToUndef, z.string().trim().max(30).optional()).transform((v) => v ?? "");
export const remittanceSetupSchema = z.object({
  sssEmployerNo: employerNo, sssPortalUrl: portalUrl, sssDueDay: dueDay,
  philhealthEmployerNo: employerNo, philhealthPortalUrl: portalUrl, philhealthDueDay: dueDay,
  pagibigEmployerNo: employerNo, pagibigPortalUrl: portalUrl, pagibigDueDay: dueDay,
});
