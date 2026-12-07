# Dumlan Trucking Services — Expense & Cash Flow Management System

A web application that replaces the `TruckingDashboard.xlsx` workbook. You enter each financial record once, and the dashboard, summaries and reports all recalculate from the database. Vehicles: **NFS, NEP, NIG**, plus **Shared/Company-wide** costs. Currency: **PHP (₱)**.

## Modules

| Module | What it does |
|---|---|
| **Dashboard** | 9 KPI cards, 7 charts and alerts. Date filters: Today, This Week, This Month, This Quarter, Year to Date, All Time and a custom range. |
| **Cash In** | Billings and collections. Tracks gross, tax and net amounts, expected collection dates and the four statuses (Pending, Partially Collected, Collected, Overdue). Warns about duplicate entries and records the bank deposit. |
| **Expenses** | Full add/edit/delete. Search and filter by date, vehicle, category and amount. Sortable, paginated table with totals. Flags unusually high expenses and accepts receipt uploads (JPG/PNG/WebP/PDF). Keeps each record's history. |
| **Bank Cash Flow** | Beginning balance, then a running balance (*previous + credits − debits*). Rows marked "Affects running balance? = No" are excluded. Rows can be back-dated and reordered within a day. Includes a **reconciliation view** against bank-statement balances. |
| **Budget Management** | *Remaining = Beginning + Allocations − Weekly Expenses*. Shows utilization, overrun alerts, weekly and monthly monitoring, and the variance against an independently stated source balance. |
| **Vehicle Summary** | Fuel, maintenance, salary allocation, amortization, parking and other costs per vehicle. Shared costs are shown separately, with a side-by-side comparison chart. |
| **Monthly Summary** | Category × month grid, collections, net and running cash flow. Choose a year and compare any two months. |
| **Reports** | 14 reports (the 12 required, plus the Monthly Financial Summary and a Mileage report). Each has filters and search, Excel and PDF export, and a print layout. |
| **VAT Tracker** | Quarterly payable vs. remitted, running total, variance, and the four statuses. Due-date reminders. |
| **Accounting Fees** | Monthly ledger with quarterly and annual roll-ups. |
| **Odometer Log** | Km since the previous reading. Flags negative readings, large jumps (configurable) and missing readings, with a mileage summary per vehicle. Odometer values entered on fuel expenses feed this log automatically. |
| **Payroll** | Employees (daily rate, trip rate, government numbers, assigned vehicle), **weekly pay runs** (days worked × daily rate, trips, overtime at 125%), SSS + EC / PhilHealth / Pag-IBIG (employee and employer shares), BIR weekly withholding tax, minimum-wage-earner exemption, loans and cash advances deducted per run, **payslips (PDF)**, monthly remittance summary, **13th-month pay**, and year-end annualization (BIR 2316 figures). Finalizing a pay run posts the payroll cost to Expenses per vehicle. Visible to Administrator and Finance only. |
| **Settings & Users** | Users and roles, expense categories (add, edit, deactivate), system settings, Excel import (preview → confirm → undo), audit trail, full-data backup and demo-data controls. |

### Roles
- **Administrator**: everything, including users, categories, settings, import and demo data.
- **Finance / Accounting**: create, edit and delete expenses, collections, bank transactions, budgets, VAT, fees and odometer readings.
- **Management / Viewer**: read-only dashboards, summaries and reports.

Permissions are enforced on the server for every action, not only by hiding buttons. A test checks that every server action calls `requirePermission`.

## Payroll rules (`src/lib/payroll.ts`)

The 2026 rates are built in and can be edited under **Payroll → Rates** (administrators):
- **SSS:** 15% of the Monthly Salary Credit (5% employee, 10% employer), MSC ₱5,000–₱35,000 in ₱500 steps; EC ₱10 (MSC below ₱15,000) or ₱30, paid by the employer.
- **PhilHealth:** 5% of monthly basic pay, with a ₱10,000 floor and ₱100,000 ceiling, split 50/50.
- **Pag-IBIG:** 2% employee and 2% employer on pay up to ₱10,000 (1% employee rate at ₱1,500 and below).
- **Withholding tax:** the BIR weekly table (TRAIN Law, effective 2023). Minimum wage earners are not taxed. The year-end uses the annual table.
- **13th month:** 1/12 of the basic pay earned in the year. 13th-month pay and other benefits up to ₱90,000 are tax-exempt.
- **Overtime:** hours × (daily rate ÷ 8 × 125%), unless the employee has a fixed OT rate.

Contributions are monthly. A weekly pay run marked **"Deduct contributions"** (normally the last run of the month) deducts the amount due on the **whole month's pay so far**, minus anything already deducted that month, so the monthly total is always right. Loans and cash advances are deducted per run until paid, never more than the pay available.

When a run is **finalized**, these amounts are posted to Expenses on the pay date, grouped by each employee's vehicle:
- salaries → **Base Salary**
- overtime → **Overtime Pay**
- trip pay → **Double Trip Pay**
- 13th month → **13th Month Pay**
- employer contributions → **Government Contributions (Employer)**

**Reopening** a run removes those expenses until you finalize it again. Once you use Payroll, stop entering salary expenses by hand, or they'll be counted twice.

## Financial rules (`src/lib/finance.ts`)

All money is stored as `NUMERIC(14,2)` and calculated in whole centavos, so there is no floating-point drift. Running balances and summaries are **never stored**. They are recalculated on every read, so an edit or delete is reflected everywhere immediately.

- **Net Cash Flow** = Total Cash In − Total Cash Out
- **Running Bank Balance** = Previous Balance + Actual Bank Credits − Actual Bank Debits (rows marked "No" are excluded)
- **Remaining Budget** = Beginning Balance + Budget Allocations − (Weekly) Expenses
- **Collection Balance** = Expected Billing Amount − Actual Collections (net received + tax withheld)
- **Monthly / Vehicle Expense Total** = sum of the expense transactions in that month / for that vehicle

**No double counting.** A collection never changes the bank balance by itself. Only a bank deposit linked to that collection does, and a database unique constraint allows only one deposit per collection. The company-wide cash-flow view uses collections; the bank ledger uses deposits. The two are kept separate, as in the workbook.

## Tech stack
Next.js 15 (App Router, Server Actions) · React 19 · TypeScript · PostgreSQL / Supabase · Drizzle ORM · Recharts · Tailwind CSS · ExcelJS · jsPDF · JWT sessions (jose, httpOnly cookie) with bcrypt passwords · Vitest.

## Getting started (local)

Requirements: Node.js 20+ and PostgreSQL 14+ (or a Supabase project).

```bash
npm install
cp .env.example .env          # set DATABASE_URL, AUTH_SECRET and the first admin's email/password
npm run db:migrate            # create the tables
npm run db:seed               # default expense categories + first administrator
npm run dev                   # http://localhost:3000
```

On Windows you can use the shortcuts in the project folder instead:
- **1 - Setup.bat**: first-time setup
- **2 - Start app.bat**: start the app
- **3 - Update app.bat**: after receiving a new version. It updates the database tables and rebuilds, and keeps your data.

Then sign in, go to **Settings & Users → Excel import**, upload `TruckingDashboard.xlsx`, review the preview and confirm. You can also import from the command line:

```bash
npm run import:xlsx -- path/to/TruckingDashboard.xlsx            # preview only
npm run import:xlsx -- path/to/TruckingDashboard.xlsx --commit   # import
```

**Demo data** (optional): `npm run db:seed:demo` creates three months of realistic sample records, all tagged **DEMO**. They are visible only after switching *Settings → Demo data → Show demo data*, which also shows a purple "DEMO DATA" banner. Demo records are never mixed into company totals, and they can be deleted from the same page.

## Deploying (Supabase + Vercel or any Node host)

1. Create a Supabase project. Copy the **Session pooler** connection string into `DATABASE_URL` and the **direct** connection string into `DIRECT_URL`. Set `DATABASE_SSL=true`.
2. Set `AUTH_SECRET` to a long random value: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`.
3. Receipts: create a **private** Storage bucket named `receipts`, then set `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_BUCKET=receipts`. Files are served only through the app's signed-in route. Locally they are kept in `./uploads`.
4. Run `npm run db:migrate` and `npm run db:seed` once against the production database.
5. `npm run build && npm start`, or deploy to Vercel (set the same environment variables there).

The login throttle and sessions work on a single instance. If you run several instances behind a load balancer, move the throttle to a shared store.

## Backups
- **In the app:** *Settings → Backup → Download full backup (.xlsx)* exports every table (password hashes excluded).
- **Database:** `npm run db:backup` writes a gzipped `pg_dump` to `backups/`. On Supabase, daily backups and point-in-time recovery are also available.

## Testing

```bash
npm test                  # all tests
npm run test:unit         # calculation rules, importer, permissions
npm run test:integration  # needs PostgreSQL; uses TEST_DATABASE_URL (default: …/ldtrucking_test)
```

The importer and end-to-end tests run against the real workbook if you place it at `tests/fixtures/TruckingDashboard.xlsx` (that folder is git-ignored because the file contains company data). The tests check that the system reproduces the workbook's own verified figures:
bank balance **₱705,821.02**, budget remaining **₱124,634.28**, January–July monthly expense totals and January collections. They also cover CRUD, back-dated and re-ordered bank rows, recalculation after edits and deletes, duplicate detection, deposit-once enforcement, re-import detection and import rollback.

## Notes from the workbook review (please check)

The importer flags each of these instead of changing anything silently:

1. **The workbook's totals miss about ₱421K.** The Monthly Summary, Vehicle Summary and Dashboard formulas only add up Expense Log rows 2–413. The 70 rows below that (Aug 15 – Sep 19, **₱421,309.42**) are not in the workbook's own totals. The system counts every row, so its August/September figures and its YTD total are higher than the workbook's.
2. **Billing Collection row 2** (₱234,751.87, no date or period) is flagged in the workbook as a possible duplicate of the Nov 16–30 check. It is imported as **Excluded** with the original note. Review it under Cash In.
3. **Budget row with no date** (₱67,896.38, between May 8 and May 20) is imported as an **Adjustment** dated May 8, as noted in the workbook's open items. Please confirm and label it. The Apr 25 source balance also differs from the calculated balance and is flagged in the Variance column.
4. **Clients aren't named.** The Billing Collection sheet doesn't name the client, so collections are imported as "Customer (not named in workbook)". Set *Settings → Default client* before importing, or edit the records afterwards.
5. **Odometer.** The Aug 6 reading of 32,595 km is under NEP in the Expense Log but was corrected to NFS in the Odometer Log, and only the corrected entry is imported. The Sep 17 "Diesel NFS" expense is assigned to **NIG** with a reading of 36,063 km, which the Odometer Log now flags as a negative jump for NIG. It probably belongs to NFS.
6. **VAT.** The Bank Cash Flow sheet shows a "Q2 VAT Payment" of ₱67,051.21 on Jul 27, but the VAT tracker has no amounts remitted, so Q1 and Q2 show as *Awaiting Payment / past due*. Enter the remittances in the VAT Tracker if they were paid.
7. **Collections before the bank ledger.** The bank ledger starts on Jul 18 2026, so collections received before then are shown as "Before ledger" rather than "Not deposited".
