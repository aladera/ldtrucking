// LD Trucking Services — Expense & Cash Flow Management System
// Database schema (PostgreSQL / Supabase).
//
// All money columns are NUMERIC(14,2) (exact decimal). Running balances, cumulative
// budget figures and summaries are NEVER stored: they are calculated from the
// transactions on every read, so creating, editing or deleting any record is
// reflected everywhere immediately and can never drift out of sync.

import {
  pgTable, pgEnum, text, varchar, boolean, integer, numeric, date, timestamp, jsonb,
  index, uniqueIndex,
} from "drizzle-orm/pg-core";
import { createId } from "@/lib/id";

const id = () => varchar("id", { length: 32 }).primaryKey().$defaultFn(createId);
const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const roleEnum = pgEnum("role", ["ADMIN", "FINANCE", "ENCODER", "VIEWER"]);
export const vehicleEnum = pgEnum("vehicle_code", ["NFS", "NEP", "NIG", "SHARED"]);
/** Where a record came from. DEMO records are hidden unless "Show demo data" is switched on. */
export const sourceEnum = pgEnum("record_source", ["MANUAL", "IMPORT", "DEMO"]);
export const cashInCategoryEnum = pgEnum("cash_in_category", [
  "CUSTOMER_BILLING", "CHECK_DEPOSIT", "CASH_DEPOSIT", "BANK_TRANSFER", "OTHER_INCOME", "CAPITAL_ALLOCATION", "REFUND",
]);
export const budgetTypeEnum = pgEnum("budget_entry_type", ["ALLOCATION", "WEEKLY_EXPENSE", "ADJUSTMENT"]);

export const users = pgTable("users", {
  id: id(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("VIEWER"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const expenseCategories = pgTable("expense_categories", {
  id: id(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(100),
  createdAt: createdAt(),
});

const tracking = () => ({
  source: sourceEnum("source").notNull().default("MANUAL"),
  importBatchId: varchar("import_batch_id", { length: 32 }),
  importRef: varchar("import_ref", { length: 80 }),
  createdById: varchar("created_by_id", { length: 32 }),
  updatedById: varchar("updated_by_id", { length: 32 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const expenses = pgTable("expenses", {
  id: id(),
  date: date("date").notNull(),
  description: varchar("description", { length: 300 }).notNull(),
  vehicle: vehicleEnum("vehicle").notNull(),
  categoryId: varchar("category_id", { length: 32 }).notNull().references(() => expenseCategories.id),
  originalCategory: varchar("original_category", { length: 120 }),
  amount: money("amount").notNull(),
  odometer: integer("odometer"),
  /** Liters bought (Fuel expenses) — with the odometer this gives km/L in Vehicles */
  liters: numeric("liters", { precision: 10, scale: 2 }),
  paymentMethod: varchar("payment_method", { length: 60 }),
  referenceNo: varchar("reference_no", { length: 80 }),
  remarks: text("remarks"),
  ...tracking(),
}, (t) => [
  index("expenses_date_idx").on(t.date),
  index("expenses_vehicle_date_idx").on(t.vehicle, t.date),
  index("expenses_category_date_idx").on(t.categoryId, t.date),
]);

export const bankAccounts = pgTable("bank_accounts", {
  id: id(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  bankName: varchar("bank_name", { length: 120 }),
  accountNoLast4: varchar("account_no_last4", { length: 4 }),
  /** Beginning bank balance and the date it applies from */
  openingBalance: money("opening_balance").notNull().default("0"),
  openingDate: date("opening_date").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const cashIns = pgTable("cash_ins", {
  id: id(),
  /** Date the collection was received (check / collection date). Null while still uncollected. */
  date: date("date"),
  billingPeriod: varchar("billing_period", { length: 80 }),
  periodStart: date("period_start"),
  periodEnd: date("period_end"),
  client: varchar("client", { length: 160 }).notNull(),
  category: cashInCategoryEnum("category").notNull().default("CUSTOMER_BILLING"),
  description: varchar("description", { length: 300 }),
  referenceNo: varchar("reference_no", { length: 80 }),
  /** Amount billed / expected. Null when not yet known. */
  billedAmount: money("billed_amount"),
  grossAmount: money("gross_amount").notNull().default("0"),
  taxAmount: money("tax_amount").notNull().default("0"),
  /** Net amount actually received (the check amount) */
  netAmount: money("net_amount").notNull().default("0"),
  expectedCollectionDate: date("expected_collection_date"),
  depositDate: date("deposit_date"),
  bankAccountId: varchar("bank_account_id", { length: 32 }).references(() => bankAccounts.id),
  paymentMethod: varchar("payment_method", { length: 60 }),
  remarks: text("remarks"),
  /** Excluded from every total (e.g. suspected duplicate under review) */
  excluded: boolean("excluded").notNull().default(false),
  excludedReason: text("excluded_reason"),
  ...tracking(),
}, (t) => [index("cash_ins_date_idx").on(t.date), index("cash_ins_period_idx").on(t.periodStart)]);

export const bankTransactions = pgTable("bank_transactions", {
  id: id(),
  bankAccountId: varchar("bank_account_id", { length: 32 }).notNull().references(() => bankAccounts.id),
  date: date("date").notNull(),
  /** Order of entry within the same date (keeps the ledger chronological) */
  sequence: integer("sequence").notNull().default(0),
  checkAmount: money("check_amount"),
  cashOut: money("cash_out").notNull().default("0"),
  cashIn: money("cash_in").notNull().default("0"),
  /** false = "No" under "Affects Running Balance?" — row is excluded from the running balance */
  affectsBalance: boolean("affects_balance").notNull().default(true),
  description: varchar("description", { length: 300 }).notNull(),
  referenceNo: varchar("reference_no", { length: 80 }),
  remarks: text("remarks"),
  cleared: boolean("cleared").notNull().default(false),
  clearedDate: date("cleared_date"),
  /** The collection this deposit came from. Unique: a collection can only be deposited once. */
  cashInId: varchar("cash_in_id", { length: 32 }).unique().references(() => cashIns.id, { onDelete: "set null" }),
  ...tracking(),
}, (t) => [index("bank_tx_order_idx").on(t.bankAccountId, t.date, t.sequence)]);

export const bankStatementBalances = pgTable("bank_statement_balances", {
  id: id(),
  bankAccountId: varchar("bank_account_id", { length: 32 }).notNull().references(() => bankAccounts.id),
  date: date("date").notNull(),
  balance: money("balance").notNull(),
  notes: text("notes"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("bank_statement_unique").on(t.bankAccountId, t.date)]);

export const budgetEntries = pgTable("budget_entries", {
  id: id(),
  date: date("date").notNull(),
  type: budgetTypeEnum("type").notNull(),
  amount: money("amount").notNull(),
  dateCoverage: varchar("date_coverage", { length: 120 }),
  coverageStart: date("coverage_start"),
  coverageEnd: date("coverage_end"),
  /** Remaining balance as stated by an independent source ledger, for variance checking */
  statedBalance: money("stated_balance"),
  remarks: text("remarks"),
  sequence: integer("sequence").notNull().default(0),
  ...tracking(),
}, (t) => [index("budget_order_idx").on(t.date, t.sequence)]);

export const vatPayments = pgTable("vat_payments", {
  id: id(),
  year: integer("year").notNull(),
  quarter: integer("quarter").notNull(),
  dueDate: date("due_date").notNull(),
  payable: money("payable"),
  remitted: money("remitted"),
  paymentDate: date("payment_date"),
  notes: text("notes"),
  ...tracking(),
}, (t) => [uniqueIndex("vat_unique").on(t.year, t.quarter, t.source)]);

// Payment record for a month's SSS / PhilHealth / Pag-IBIG remittance (Payroll → Contributions & remittances).
export const remittancePayments = pgTable("remittance_payments", {
  id: id(),
  agency: varchar("agency", { length: 12 }).notNull(), // SSS | PHILHEALTH | PAGIBIG
  month: varchar("month", { length: 7 }).notNull(), // YYYY-MM of the pay dates covered
  amount: money("amount").notNull(),
  paidOn: date("paid_on").notNull(),
  referenceNo: varchar("reference_no", { length: 60 }),
  notes: text("notes"),
  createdById: varchar("created_by_id", { length: 32 }),
  updatedById: varchar("updated_by_id", { length: 32 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("remittance_agency_month").on(t.agency, t.month)]);

export const accountingFees = pgTable("accounting_fees", {
  id: id(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  feeAmount: money("fee_amount"),
  paid: boolean("paid").notNull().default(false),
  paymentDate: date("payment_date"),
  notes: text("notes"),
  ...tracking(),
}, (t) => [uniqueIndex("fee_unique").on(t.year, t.month, t.source)]);

export const odometerReadings = pgTable("odometer_readings", {
  id: id(),
  vehicle: vehicleEnum("vehicle").notNull(),
  date: date("date").notNull(),
  /** Null = a fuel-up where the odometer was not captured (reported as a missing reading) */
  reading: integer("reading"),
  notes: text("notes"),
  ...tracking(),
}, (t) => [index("odometer_vehicle_date_idx").on(t.vehicle, t.date)]);

export const attachments = pgTable("attachments", {
  id: id(),
  entityType: varchar("entity_type", { length: 40 }).notNull(),
  entityId: varchar("entity_id", { length: 32 }).notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 100 }).notNull(),
  size: integer("size").notNull(),
  storageKey: varchar("storage_key", { length: 300 }).notNull().unique(),
  uploadedById: varchar("uploaded_by_id", { length: 32 }),
  createdAt: createdAt(),
}, (t) => [index("attachments_entity_idx").on(t.entityType, t.entityId)]);

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  userId: varchar("user_id", { length: 32 }).references(() => users.id, { onDelete: "set null" }),
  userName: varchar("user_name", { length: 120 }),
  action: varchar("action", { length: 30 }).notNull(),
  entity: varchar("entity", { length: 40 }).notNull(),
  entityId: varchar("entity_id", { length: 32 }),
  summary: text("summary"),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: createdAt(),
}, (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_created_idx").on(t.createdAt)]);

export const importBatches = pgTable("import_batches", {
  id: id(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("PREVIEW"),
  payload: jsonb("payload").notNull(),
  summary: jsonb("summary"),
  createdById: varchar("created_by_id", { length: 32 }),
  createdAt: createdAt(),
  committedAt: timestamp("committed_at", { withTimezone: true }),
});

export const settings = pgTable("settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

export type Expense = typeof expenses.$inferSelect;
export type CashIn = typeof cashIns.$inferSelect;
export type BankTransaction = typeof bankTransactions.$inferSelect;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type BudgetEntry = typeof budgetEntries.$inferSelect;
export type VatPayment = typeof vatPayments.$inferSelect;
export type AccountingFee = typeof accountingFees.$inferSelect;
export type OdometerReading = typeof odometerReadings.$inferSelect;
export type User = typeof users.$inferSelect;
export type Role = (typeof roleEnum.enumValues)[number];
export type VehicleCode = (typeof vehicleEnum.enumValues)[number];
export type RecordSource = (typeof sourceEnum.enumValues)[number];
export type CashInCategory = (typeof cashInCategoryEnum.enumValues)[number];
export type BudgetEntryType = (typeof budgetTypeEnum.enumValues)[number];

// ============================================================== Payroll
export const loanTypeEnum = pgEnum("loan_type", ["CASH_ADVANCE", "SSS_LOAN", "PAGIBIG_LOAN", "OTHER"]);
export const payrollStatusEnum = pgEnum("payroll_status", ["DRAFT", "FINALIZED"]);

export const employees = pgTable("employees", {
  id: id(),
  employeeNo: varchar("employee_no", { length: 30 }),
  name: varchar("name", { length: 160 }).notNull(),
  position: varchar("position", { length: 80 }).notNull().default("Driver"),
  /** Vehicle the employee is normally assigned to (payroll is posted to this vehicle's expenses) */
  vehicle: vehicleEnum("vehicle").notNull().default("SHARED"),
  // --- Employee profile (Employees module) ---
  nickname: varchar("nickname", { length: 60 }),
  birthDate: date("birth_date"),
  sex: varchar("sex", { length: 10 }),
  civilStatus: varchar("civil_status", { length: 20 }),
  mobile: varchar("mobile", { length: 30 }),
  email: varchar("email", { length: 160 }),
  address: text("address"),
  emergencyName: varchar("emergency_name", { length: 160 }),
  emergencyRelationship: varchar("emergency_relationship", { length: 60 }),
  emergencyPhone: varchar("emergency_phone", { length: 30 }),
  employmentType: varchar("employment_type", { length: 30 }),
  dateSeparated: date("date_separated"),
  separationReason: varchar("separation_reason", { length: 200 }),
  licenseNo: varchar("license_no", { length: 30 }),
  licenseType: varchar("license_type", { length: 30 }),
  licenseRestrictions: varchar("license_restrictions", { length: 60 }),
  licenseExpiry: date("license_expiry"),
  nbiExpiry: date("nbi_expiry"),
  drugTestExpiry: date("drug_test_expiry"),
  medicalExpiry: date("medical_expiry"),
  // --- Pay settings (Payroll module); 0 = not yet on payroll ---
  dailyRate: money("daily_rate").notNull().default("0"),
  tripRate: money("trip_rate").notNull().default("0"),
  /** Optional fixed overtime hourly rate; blank = daily rate ÷ 8 × 125% */
  otHourlyRate: money("ot_hourly_rate"),
  isMinimumWageEarner: boolean("is_minimum_wage_earner").notNull().default(false),
  sssNo: varchar("sss_no", { length: 20 }),
  philhealthNo: varchar("philhealth_no", { length: 20 }),
  pagibigNo: varchar("pagibig_no", { length: 20 }),
  tin: varchar("tin", { length: 20 }),
  hireDate: date("hire_date"),
  active: boolean("active").notNull().default(true),
  remarks: text("remarks"),
  ...tracking(),
});

export const employeeLoans = pgTable("employee_loans", {
  id: id(),
  employeeId: varchar("employee_id", { length: 32 }).notNull().references(() => employees.id),
  type: loanTypeEnum("type").notNull().default("CASH_ADVANCE"),
  description: varchar("description", { length: 200 }),
  principal: money("principal").notNull(),
  /** Amount deducted each pay run until paid off */
  deductionPerRun: money("deduction_per_run").notNull(),
  startDate: date("start_date").notNull(),
  active: boolean("active").notNull().default(true),
  ...tracking(),
}, (t) => [index("loans_employee_idx").on(t.employeeId)]);

export const payrollRuns = pgTable("payroll_runs", {
  id: id(),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  payDate: date("pay_date").notNull(),
  status: payrollStatusEnum("status").notNull().default("DRAFT"),
  /** Deduct SSS / PhilHealth / Pag-IBIG in this run (normally the last pay run of the month) */
  deductContributions: boolean("deduct_contributions").notNull().default(false),
  /** Pay the 13th-month balance in this run */
  includeThirteenth: boolean("include_thirteenth").notNull().default(false),
  notes: text("notes"),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  finalizedById: varchar("finalized_by_id", { length: 32 }),
  ...tracking(),
}, (t) => [index("payroll_runs_paydate_idx").on(t.payDate)]);

export const payrollItems = pgTable("payroll_items", {
  id: id(),
  runId: varchar("run_id", { length: 32 }).notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
  employeeId: varchar("employee_id", { length: 32 }).notNull().references(() => employees.id),
  vehicle: vehicleEnum("vehicle").notNull(),
  // inputs
  daysWorked: numeric("days_worked", { precision: 5, scale: 2 }).notNull().default("0"),
  dailyRate: money("daily_rate").notNull(),
  trips: integer("trips").notNull().default(0),
  tripRate: money("trip_rate").notNull().default("0"),
  otHours: numeric("ot_hours", { precision: 6, scale: 2 }).notNull().default("0"),
  otRate: money("ot_rate").notNull().default("0"),
  otherTaxable: money("other_taxable").notNull().default("0"),
  otherNonTaxable: money("other_non_taxable").notNull().default("0"),
  otherDeductions: money("other_deductions").notNull().default("0"),
  isMinimumWageEarner: boolean("is_minimum_wage_earner").notNull().default(false),
  // results (recalculated on every save while the run is a draft; frozen when finalized)
  basicPay: money("basic_pay").notNull().default("0"),
  tripPay: money("trip_pay").notNull().default("0"),
  otPay: money("ot_pay").notNull().default("0"),
  thirteenthMonth: money("thirteenth_month").notNull().default("0"),
  gross: money("gross").notNull().default("0"),
  sssEe: money("sss_ee").notNull().default("0"),
  sssEr: money("sss_er").notNull().default("0"),
  ec: money("ec").notNull().default("0"),
  phicEe: money("phic_ee").notNull().default("0"),
  phicEr: money("phic_er").notNull().default("0"),
  hdmfEe: money("hdmf_ee").notNull().default("0"),
  hdmfEr: money("hdmf_er").notNull().default("0"),
  taxableIncome: money("taxable_income").notNull().default("0"),
  withholdingTax: money("withholding_tax").notNull().default("0"),
  loanDeductions: money("loan_deductions").notNull().default("0"),
  netPay: money("net_pay").notNull().default("0"),
  remarks: text("remarks"),
}, (t) => [uniqueIndex("payroll_item_unique").on(t.runId, t.employeeId), index("payroll_items_employee_idx").on(t.employeeId)]);

export const payrollLoanDeductions = pgTable("payroll_loan_deductions", {
  id: id(),
  itemId: varchar("item_id", { length: 32 }).notNull().references(() => payrollItems.id, { onDelete: "cascade" }),
  loanId: varchar("loan_id", { length: 32 }).notNull().references(() => employeeLoans.id),
  amount: money("amount").notNull(),
}, (t) => [index("loan_ded_loan_idx").on(t.loanId)]);

export type Employee = typeof employees.$inferSelect;
export type PayrollRun = typeof payrollRuns.$inferSelect;
export type PayrollItem = typeof payrollItems.$inferSelect;
