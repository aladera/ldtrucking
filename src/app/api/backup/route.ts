import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/server/audit";

// Full data export (admin only): one worksheet per table. Password hashes are never exported.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "admin")) return NextResponse.json({ error: "Administrators only" }, { status: 403 });
  const tables: [string, unknown[]][] = [
    ["expenses", await db.select().from(schema.expenses)],
    ["expense_categories", await db.select().from(schema.expenseCategories)],
    ["cash_ins", await db.select().from(schema.cashIns)],
    ["bank_accounts", await db.select().from(schema.bankAccounts)],
    ["bank_transactions", await db.select().from(schema.bankTransactions)],
    ["bank_statement_balances", await db.select().from(schema.bankStatementBalances)],
    ["budget_entries", await db.select().from(schema.budgetEntries)],
    ["vat_payments", await db.select().from(schema.vatPayments)],
    ["accounting_fees", await db.select().from(schema.accountingFees)],
    ["odometer_readings", await db.select().from(schema.odometerReadings)],
    ["employees", await db.select().from(schema.employees)],
    ["employee_loans", await db.select().from(schema.employeeLoans)],
    ["payroll_runs", await db.select().from(schema.payrollRuns)],
    ["payroll_items", await db.select().from(schema.payrollItems)],
    ["payroll_loan_deductions", await db.select().from(schema.payrollLoanDeductions)],
    ["attachments", await db.select().from(schema.attachments)],
    ["settings", await db.select().from(schema.settings)],
    ["users", (await db.select().from(schema.users)).map(({ passwordHash: _p, ...u }) => { void _p; return u; })],
    ["audit_logs", await db.select().from(schema.auditLogs)],
  ];
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of tables) {
    const ws = wb.addWorksheet(name);
    const recs = rows as Record<string, unknown>[];
    const cols = recs.length ? Object.keys(recs[0]) : ["(empty)"];
    ws.addRow(cols).font = { bold: true };
    for (const r of recs) ws.addRow(cols.map((c) => { const v = r[c]; return v instanceof Date ? v.toISOString() : v !== null && typeof v === "object" ? JSON.stringify(v) : v; }));
  }
  await audit(db, user, "EXPORT", "backup", null, "Downloaded full data backup");
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new NextResponse(new Uint8Array(buf), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="ldtrucking_backup_${new Date().toISOString().slice(0, 10)}.xlsx"`, "Cache-Control": "no-store" } });
}
