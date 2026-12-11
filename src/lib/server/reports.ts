// Report definitions. One definition produces the on-screen table, the Excel file,
// the PDF and the print view, so all four always show the same figures.
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, type Cents } from "@/lib/money";
import { formatDate, formatMonth, isISODate, MONTH_NAMES, resolveRange, todayISO, type DateRange } from "@/lib/dates";
import { expenseWhere } from "./queries/expenses";
import { allCashIns, cashInTotals } from "./queries/cashin";
import { bankLedger, budgetData, feeData, getDefaultBankAccount, odometerData, vatData } from "./queries/ledgers";
import { monthlySummary, vehicleSummary, chartMonths } from "./queries/summary";
import { collectionsByMonth } from "./queries/cashin";
import { monthlyCashFlow } from "@/lib/finance";
import { CASH_IN_CATEGORY_LABELS, VEHICLE_LABELS } from "./queries/common";
import type { Permission } from "@/lib/permissions";
import { finalizedItems, remittances as remittanceSummary, yearEnd } from "./payroll";
import { listEmployeeProfiles } from "./employees";
import { employeeExpiries, missingGovIds, serviceLength } from "@/lib/employees";

export type ColType = "text" | "money" | "date" | "int" | "pct";
export interface Column { key: string; label: string; type?: ColType }
export interface ReportResult {
  title: string; subtitle: string; columns: Column[]; rows: Record<string, unknown>[];
  totals?: Record<string, unknown>; notes?: string[];
}
export interface ReportFilters { range: DateRange; vehicle?: string; categoryId?: string; q?: string; year?: number; status?: string }
type FilterKind = "date" | "vehicle" | "category" | "search" | "year" | "status";

export interface ReportDef { slug: string; title: string; description: string; group: string; filters: FilterKind[]; defaultRange?: string; permission?: Permission; statusOptions?: string[]; run: (f: ReportFilters) => Promise<ReportResult> }

const GROUPS = [
  { key: "fuel", label: "Fuel", match: (c: string) => c === "Fuel" },
  { key: "maint", label: "Maintenance", match: (c: string) => c === "Maintenance & Repairs" },
  { key: "salary", label: "Salaries", match: (c: string) => ["Base Salary", "Overtime Pay", "Double Trip Pay", "Training Fee"].includes(c) },
  { key: "amort", label: "Amortization", match: (c: string) => c === "Monthly Amortization" },
  { key: "parking", label: "Parking", match: (c: string) => c === "Parking Fee" },
];

function rangeText(f: ReportFilters) {
  const parts = [`${formatDate(f.range.from)} – ${formatDate(f.range.to)}`];
  if (f.vehicle) parts.push(`Vehicle: ${VEHICLE_LABELS[f.vehicle] ?? f.vehicle}`);
  if (f.q) parts.push(`Search: “${f.q}”`);
  return parts.join(" · ");
}

/** Text search across every cell of the produced rows (applies to all reports). */
function searchRows(rows: Record<string, unknown>[], q?: string) {
  if (!q) return rows;
  const s = q.toLowerCase();
  return rows.filter((r) => Object.values(r).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(s)));
}

const sumKey = (rows: Record<string, unknown>[], k: string) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);

async function expenseRows(f: ReportFilters) {
  const e = schema.expenses, c = schema.expenseCategories;
  const where = await expenseWhere({ from: f.range.from, to: f.range.to, vehicle: f.vehicle, categoryId: f.categoryId, q: f.q });
  return db.select({ id: e.id, date: e.date, description: e.description, vehicle: e.vehicle, category: c.name, original: e.originalCategory, amount: e.amount, paymentMethod: e.paymentMethod, referenceNo: e.referenceNo, odometer: e.odometer, remarks: e.remarks })
    .from(e).innerJoin(c, eq(c.id, e.categoryId)).where(where).orderBy(asc(e.date), asc(e.createdAt));
}

function periodKey(date: string, by: "day" | "week" | "month" | "year") {
  if (by === "day") return date;
  if (by === "month") return date.slice(0, 7);
  if (by === "year") return date.slice(0, 4);
  const d = new Date(date + "T00:00:00Z"); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); return d.toISOString().slice(0, 10);
}
function periodLabel(k: string, by: "day" | "week" | "month" | "year") {
  if (by === "day") return formatDate(k);
  if (by === "month") return formatMonth(k);
  if (by === "year") return k;
  const end = new Date(k + "T00:00:00Z"); end.setUTCDate(end.getUTCDate() + 6);
  return `${formatDate(k)} – ${formatDate(end.toISOString().slice(0, 10))}`;
}

function periodExpenseReport(by: "day" | "week" | "month" | "year", title: string): ReportDef["run"] {
  return async (f) => {
    const rows = await expenseRows(f);
    const buckets = new Map<string, Record<string, number>>();
    for (const r of rows) {
      const k = periodKey(r.date, by);
      const b = buckets.get(k) ?? { n: 0, fuel: 0, maint: 0, salary: 0, amort: 0, parking: 0, other: 0, total: 0 };
      const amt = toCents(r.amount);
      const g = GROUPS.find((x) => x.match(r.category))?.key ?? "other";
      b[g] += amt; b.total += amt; b.n += 1;
      buckets.set(k, b);
    }
    const out = [...buckets].sort((a, b) => a[0].localeCompare(b[0])).map(([k, b]) => ({ period: periodLabel(k, by), ...b }));
    const cols: Column[] = [{ key: "period", label: by === "day" ? "Date" : by === "week" ? "Week" : by === "month" ? "Month" : "Year" }, { key: "n", label: "Transactions", type: "int" },
      ...GROUPS.map((g) => ({ key: g.key, label: g.label, type: "money" as const })), { key: "other", label: "Other", type: "money" }, { key: "total", label: "Total", type: "money" }];
    const totals: Record<string, unknown> = { period: "Total" };
    for (const c of cols.slice(1)) totals[c.key] = sumKey(out, c.key);
    return { title, subtitle: rangeText(f), columns: cols, rows: out, totals, notes: ["Salaries = Base Salary + Overtime + Double Trip Pay + Training Fee."] };
  };
}

export const REPORTS: ReportDef[] = [
  { slug: "daily-expenses", group: "Expenses", title: "Daily Expense Report", description: "Expenses per day, split by main category groups.", filters: ["date", "vehicle", "category", "search"], defaultRange: "month", run: periodExpenseReport("day", "Daily Expense Report") },
  { slug: "weekly-expenses", group: "Expenses", title: "Weekly Expense Report", description: "Expenses per week (Monday–Sunday).", filters: ["date", "vehicle", "category", "search"], defaultRange: "quarter", run: periodExpenseReport("week", "Weekly Expense Report") },
  { slug: "monthly-expenses", group: "Expenses", title: "Monthly Expense Report", description: "Expenses per month.", filters: ["date", "vehicle", "category", "search"], run: periodExpenseReport("month", "Monthly Expense Report") },
  { slug: "annual-expenses", group: "Expenses", title: "Annual Expense Report", description: "Expenses per year.", filters: ["date", "vehicle", "category", "search"], defaultRange: "all", run: periodExpenseReport("year", "Annual Expense Report") },
  {
    slug: "expenses", group: "Expenses", title: "Cash Out Report", description: "Every expense transaction (money paid out) with its details.", filters: ["date", "vehicle", "category", "search"],
    run: async (f) => {
      const rows = (await expenseRows(f)).map((r) => ({ ...r, vehicle: VEHICLE_LABELS[r.vehicle], amount: toCents(r.amount) }));
      return {
        title: "Cash Out Report", subtitle: rangeText(f), rows,
        columns: [{ key: "date", label: "Date", type: "date" }, { key: "description", label: "Description" }, { key: "vehicle", label: "Vehicle" }, { key: "category", label: "Category" }, { key: "original", label: "Original category" },
          { key: "paymentMethod", label: "Payment" }, { key: "referenceNo", label: "Reference" }, { key: "odometer", label: "Odometer", type: "int" }, { key: "amount", label: "Amount", type: "money" }],
        totals: { date: "Total", amount: sumKey(rows, "amount") },
      };
    },
  },
  {
    slug: "collections", group: "Cash In", title: "Cash In / Collection Report", description: "Collections with gross, tax, net, status and deposit.", filters: ["date", "status", "search"],
    run: async (f) => {
      const all = await allCashIns({ from: f.range.from, to: f.range.to, status: f.status, dir: "asc" });
      const pairs = all.map((r) => ({ src: r, row: {
        date: r.date, period: r.billingPeriod ?? "", client: r.client, category: CASH_IN_CATEGORY_LABELS[r.category], referenceNo: r.referenceNo,
        billed: r.billedAmount, gross: r.grossAmount, tax: r.taxAmount, net: r.netAmount, balance: r.status === "Collected" ? null : r.balance,
        status: r.excluded ? `Excluded (${r.excludedReason ?? ""})` : r.status, depositDate: r.depositDate,
      } as Record<string, unknown> }));
      const shown = f.q ? pairs.filter((p) => searchRows([p.row], f.q).length > 0) : pairs;
      const rows = shown.map((p) => p.row);
      const live = shown.filter((p) => !p.src.excluded).map((p) => p.row);
      const t = cashInTotals(shown.map((p) => p.src));
      return {
        title: "Cash In / Collection Report", subtitle: rangeText(f), rows,
        columns: [{ key: "date", label: "Date received", type: "date" }, { key: "period", label: "Billing period" }, { key: "client", label: "Client" }, { key: "category", label: "Category" }, { key: "referenceNo", label: "Check / ref" },
          { key: "billed", label: "Billed", type: "money" }, { key: "gross", label: "Gross", type: "money" }, { key: "tax", label: "Tax", type: "money" }, { key: "net", label: "Net received", type: "money" },
          { key: "balance", label: "Balance", type: "money" }, { key: "status", label: "Status" }, { key: "depositDate", label: "Deposited", type: "date" }],
        totals: { date: "Total (excl. excluded)", gross: sumKey(live, "gross"), tax: sumKey(live, "tax"), net: sumKey(live, "net"), balance: sumKey(live, "balance") },
        notes: [`Collected but not yet deposited: ₱${(t.undeposited / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}.`, "Date filter uses the date received (or the billing period start for uncollected billings)."],
      };
    },
  },
  {
    slug: "monthly-cashflow", group: "Cash Flow", title: "Monthly Cash Flow Report", description: "Collections, expenses, net and running cash flow per month.", filters: ["date", "search"],
    run: async (f) => {
      const [months, coll] = await Promise.all([chartMonths(f.range), collectionsByMonth(f.range.from, f.range.to)]);
      const e = schema.expenses;
      const expRows = await db.select({ m: sql<string>`to_char(${e.date},'YYYY-MM')`, t: sql<string>`sum(${e.amount})` }).from(e)
        .where(await expenseWhere({ from: f.range.from, to: f.range.to })).groupBy(sql`1`);
      const exp = new Map(expRows.map((r) => [r.m, toCents(r.t)]));
      const cf = monthlyCashFlow(months, coll, exp).map((r) => ({ month: formatMonth(r.month), cashIn: r.cashIn, cashOut: r.cashOut, net: r.net, running: r.running }));
      const rows = searchRows(cf, f.q);
      return {
        title: "Monthly Cash Flow Report", subtitle: rangeText(f), rows,
        columns: [{ key: "month", label: "Month" }, { key: "cashIn", label: "Total collections", type: "money" }, { key: "cashOut", label: "Total expenses", type: "money" }, { key: "net", label: "Net cash flow", type: "money" }, { key: "running", label: "Running balance", type: "money" }],
        totals: { month: "Total", cashIn: sumKey(rows, "cashIn"), cashOut: sumKey(rows, "cashOut"), net: sumKey(rows, "net") },
        notes: ["Company-wide cash flow (collections by date received − expenses). Separate from the Bank Cash Flow ledger."],
      };
    },
  },
  {
    slug: "monthly-summary", group: "Cash Flow", title: "Monthly Financial Summary", description: "Expenses per category for each month of a year, with collections and net cash flow.", filters: ["year", "search"],
    run: async (f) => {
      const year = f.year ?? Number(todayISO().slice(0, 4));
      const d = await monthlySummary(year);
      const mk = (label: string, values: Cents[], total?: Cents) => ({ category: label, ...Object.fromEntries(values.map((v, i) => [`m${i}`, v])), total: total ?? values.reduce((a, b) => a + b, 0) });
      const rows = searchRows([
        ...d.grid.map((g) => mk(g.category, g.values, g.total)),
        mk("TOTAL EXPENSES", d.monthTotals),
        mk("Collections", d.cashflow.map((c) => c.cashIn)),
        mk("Net cash flow", d.cashflow.map((c) => c.net)),
        { ...mk("Running cash flow balance", d.cashflow.map((c) => c.running)), total: null },
      ], f.q);
      return {
        title: `Monthly Financial Summary ${year}`, subtitle: `Calendar year ${year}`, rows,
        columns: [{ key: "category", label: "Category" }, ...MONTH_NAMES.map((m, i) => ({ key: `m${i}`, label: m.slice(0, 3), type: "money" as const })), { key: "total", label: "Total", type: "money" }],
      };
    },
  },
  {
    slug: "bank", group: "Bank", title: "Bank Transaction Report", description: "Bank ledger with running balance.", filters: ["date", "search"],
    run: async (f) => {
      const acct = await getDefaultBankAccount();
      if (!acct) return { title: "Bank Transaction Report", subtitle: "No bank account set up", columns: [], rows: [] };
      const l = (await bankLedger(acct.id))!;
      const before = l.ledger.filter((r) => r.date < f.range.from);
      const opening = before.length ? before[before.length - 1].balance : l.opening;
      const rows = searchRows(l.ledger.filter((r) => r.date >= f.range.from && r.date <= f.range.to).map((r) => ({
        date: r.date, description: r.description, referenceNo: r.referenceNo, check: r.checkAmount, out: r.cashOut || null, in: r.cashIn || null,
        affects: r.affectsBalance ? "Yes" : "No", balance: r.balance, cleared: r.cleared ? "Yes" : "", remarks: r.remarks,
      })), f.q);
      const counted = rows.filter((r) => r.affects === "Yes");
      return {
        title: "Bank Transaction Report", subtitle: `${acct.name} · ${rangeText(f)}`, rows,
        columns: [{ key: "date", label: "Date", type: "date" }, { key: "description", label: "Description" }, { key: "referenceNo", label: "Reference" }, { key: "check", label: "Check amount", type: "money" },
          { key: "out", label: "OUT", type: "money" }, { key: "in", label: "IN", type: "money" }, { key: "affects", label: "Affects balance" }, { key: "balance", label: "Running balance", type: "money" }, { key: "cleared", label: "Cleared" }, { key: "remarks", label: "Remarks" }],
        totals: { date: "Total (counted rows)", out: sumKey(counted, "out"), in: sumKey(counted, "in") },
        notes: [`Balance brought forward at ${formatDate(f.range.from)}: ₱${(opening / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}. Current balance: ₱${(l.current / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}.`],
      };
    },
  },
  {
    slug: "vehicles", group: "Vehicles", title: "Vehicle Expense Report", description: "Expense groups per vehicle (NFS, NEP, NIG, Shared).", filters: ["date", "vehicle", "search"],
    run: async (f) => {
      const v = await vehicleSummary(f.range.from, f.range.to);
      const idx = f.vehicle ? [v.vehicles.indexOf(f.vehicle as never)] : v.vehicles.map((_, i) => i);
      const cols: Column[] = [{ key: "label", label: "Expense group" }, ...idx.map((i) => ({ key: v.vehicles[i], label: VEHICLE_LABELS[v.vehicles[i]], type: "money" as const })), { key: "total", label: "Total", type: "money" }];
      const mk = (label: string, values: Cents[]) => ({ label, ...Object.fromEntries(idx.map((i) => [v.vehicles[i], values[i]])), total: idx.reduce((a, i) => a + values[i], 0) });
      const rows = searchRows([...v.summary.map((g) => mk(g.label, g.values)), ...v.detail.map((d) => mk(`  · ${d.category}`, d.values))], f.q);
      return { title: "Vehicle Expense Report", subtitle: rangeText(f), columns: cols, rows, totals: mk("Total expenses", v.totals), notes: ["Rows marked “·” break the totals down by individual category."] };
    },
  },
  {
    slug: "budget", group: "Budget", title: "Budget Utilization Report", description: "Allocations, weekly expenses, remaining budget and variance.", filters: ["date", "search"], defaultRange: "all",
    run: async (f) => {
      const b = await budgetData();
      const rows = searchRows(b.ledger.filter((r) => r.date >= f.range.from && r.date <= f.range.to).map((r) => ({
        date: r.date, coverage: r.dateCoverage, allocation: r.type !== "WEEKLY_EXPENSE" ? r.amount : null, expense: r.type === "WEEKLY_EXPENSE" ? r.amount : null,
        cumAllocated: r.cumulativeAllocated, cumExpenses: r.cumulativeExpenses, remaining: r.remaining, utilization: r.cumulativeAllocated ? r.cumulativeExpenses / r.cumulativeAllocated : 0,
        stated: r.statedBalance, variance: r.variance, remarks: r.remarks,
      })), f.q);
      return {
        title: "Budget Utilization Report", subtitle: rangeText(f), rows,
        columns: [{ key: "date", label: "Date", type: "date" }, { key: "coverage", label: "Coverage" }, { key: "allocation", label: "Allocation", type: "money" }, { key: "expense", label: "Weekly expense", type: "money" },
          { key: "cumAllocated", label: "Cum. allocated", type: "money" }, { key: "cumExpenses", label: "Cum. expenses", type: "money" }, { key: "remaining", label: "Remaining", type: "money" }, { key: "utilization", label: "Utilization", type: "pct" },
          { key: "stated", label: "Source balance", type: "money" }, { key: "variance", label: "Variance", type: "money" }, { key: "remarks", label: "Remarks" }],
        totals: { date: "Period total", allocation: sumKey(rows, "allocation"), expense: sumKey(rows, "expense") },
        notes: [`Beginning balance ₱${(b.beginning / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}${b.beginningDate ? ` (${formatDate(b.beginningDate)})` : ""}. Overall remaining ₱${(b.totals.remaining / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}, utilization ${(b.totals.utilization * 100).toFixed(1)}%.`],
      };
    },
  },
  {
    slug: "vat", group: "Tax & Fees", title: "VAT Payment Report", description: "Quarterly VAT payable, remitted, variance and status.", filters: ["year", "search"],
    run: async (f) => {
      const d = await vatData(f.year);
      const rows = searchRows(d.rows.map((r) => ({ quarter: `Q${r.quarter} ${r.year}`, due: r.dueDate, payable: r.payable, remitted: r.remitted, paymentDate: r.paymentDate, running: r.runningRemitted, variance: r.variance, status: r.status, notes: r.notes })), f.q);
      return {
        title: "VAT Payment Report", subtitle: f.year ? `Year ${f.year}` : "All years", rows,
        columns: [{ key: "quarter", label: "Quarter" }, { key: "due", label: "Due date", type: "date" }, { key: "payable", label: "Actual payable", type: "money" }, { key: "remitted", label: "Remitted", type: "money" }, { key: "paymentDate", label: "Payment date", type: "date" },
          { key: "running", label: "Running total remitted", type: "money" }, { key: "variance", label: "Variance", type: "money" }, { key: "status", label: "Status" }, { key: "notes", label: "Notes" }],
        totals: { quarter: "Total", payable: d.totals.payable, remitted: d.totals.remitted, variance: d.totals.variance },
      };
    },
  },
  {
    slug: "accounting-fees", group: "Tax & Fees", title: "Accounting Fee Report", description: "Monthly accounting fees with quarterly and annual totals.", filters: ["year", "search"],
    run: async (f) => {
      const d = await feeData(f.year);
      const rows = searchRows(d.rows.map((r) => ({ month: `${MONTH_NAMES[r.month - 1]} ${r.year}`, quarter: `Q${r.quarter}`, fee: r.feeAmount, status: r.status, paymentDate: r.paymentDate, notes: r.notes })), f.q);
      return {
        title: "Accounting Fee Report", subtitle: f.year ? `Year ${f.year}` : "All years", rows,
        columns: [{ key: "month", label: "Month" }, { key: "quarter", label: "Quarter" }, { key: "fee", label: "Fee amount", type: "money" }, { key: "status", label: "Status" }, { key: "paymentDate", label: "Payment date", type: "date" }, { key: "notes", label: "Notes" }],
        totals: { month: "Total", fee: d.total },
        notes: d.quarters.map((q) => `Q${q.quarter}: ₱${(q.total / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} (${q.monthsPaid} paid, ${q.monthsOutstanding} outstanding)`),
      };
    },
  },
  {
    slug: "odometer", group: "Vehicles", title: "Mileage Report", description: "Odometer readings, km travelled and data checks per vehicle.", filters: ["date", "vehicle", "search"], defaultRange: "all",
    run: async (f) => {
      const d = await odometerData();
      const rows = searchRows(d.filter((v) => !f.vehicle || v.vehicle === f.vehicle).flatMap((v) => v.rows.filter((r) => r.date >= f.range.from && r.date <= f.range.to)
        .map((r) => ({ vehicle: v.vehicle, date: r.date, reading: r.reading, km: r.kmSincePrevious, status: r.status, notes: r.notes }))), f.q);
      return {
        title: "Mileage Report", subtitle: rangeText(f), rows,
        columns: [{ key: "vehicle", label: "Vehicle" }, { key: "date", label: "Date", type: "date" }, { key: "reading", label: "Reading (km)", type: "int" }, { key: "km", label: "Km since previous", type: "int" }, { key: "status", label: "Data check" }, { key: "notes", label: "Notes" }],
        notes: d.map((v) => `${v.vehicle}: latest ${v.summary.latestReading?.toLocaleString() ?? "—"} km, ${v.summary.totalKm.toLocaleString()} valid km logged, ${v.summary.flagged} flagged, ${v.summary.missing} missing.`),
      };
    },
  },
  {
    slug: "employee-masterlist", group: "Employees", permission: "employees", title: "Employee Masterlist", description: "Every employee with position, vehicle, contact, government numbers and license / clearance expiry.",
    filters: ["status", "vehicle", "search"], statusOptions: ["Active", "Inactive"],
    run: async (f) => {
      const today = todayISO();
      const status = f.status === "Inactive" ? "inactive" : f.status === "Active" ? "active" : "all";
      const emps = (await listEmployeeProfiles({ status, q: f.q })).filter((e) => !f.vehicle || e.vehicle === f.vehicle);
      const rows = emps.map((e) => {
        const exp = employeeExpiries(e, today).filter((x) => x.state !== "ok");
        return {
          employeeNo: e.employeeNo, name: e.name, position: e.position, type: e.employmentType, vehicle: VEHICLE_LABELS[e.vehicle], hireDate: e.hireDate,
          service: serviceLength(e.hireDate, e.dateSeparated ?? today), mobile: e.mobile, sss: e.sssNo, philhealth: e.philhealthNo, pagibig: e.pagibigNo, tin: e.tin,
          license: e.licenseNo, licenseExpiry: e.licenseExpiry,
          attention: [...exp.map((x) => `${x.label} ${x.state === "expired" ? "expired" : "expiring"}`), ...(missingGovIds(e).length ? [`No ${missingGovIds(e).join("/")}`] : [])].join("; "),
          status: e.active ? "Active" : e.dateSeparated ? `Separated ${formatDate(e.dateSeparated)}` : "Inactive",
        };
      });
      return {
        title: "Employee Masterlist", subtitle: `As of ${formatDate(today)} · ${rows.length} employee(s)`, rows,
        columns: [{ key: "employeeNo", label: "Emp. no." }, { key: "name", label: "Name" }, { key: "position", label: "Position" }, { key: "type", label: "Status type" }, { key: "vehicle", label: "Vehicle" },
          { key: "hireDate", label: "Date hired", type: "date" }, { key: "service", label: "Service" }, { key: "mobile", label: "Mobile" }, { key: "sss", label: "SSS no." }, { key: "philhealth", label: "PhilHealth no." },
          { key: "pagibig", label: "Pag-IBIG no." }, { key: "tin", label: "TIN" }, { key: "license", label: "License no." }, { key: "licenseExpiry", label: "License expiry", type: "date" },
          { key: "attention", label: "Needs attention" }, { key: "status", label: "Status" }],
        notes: ["“Needs attention” lists licenses and clearances that are expired or expire within 30 days, and missing government numbers."],
      };
    },
  },
  {
    slug: "payroll-register", group: "Payroll", permission: "payroll", title: "Payroll Register", description: "Every employee's pay, contributions, tax and net pay per pay run.", filters: ["date", "vehicle", "search"], defaultRange: "month",
    run: async (f) => {
      const rows = searchRows((await finalizedItems(f.range.from, f.range.to)).filter((i) => !f.vehicle || i.vehicle === f.vehicle).map((i) => ({
        payDate: i.payDate, name: i.name, position: i.position, days: i.daysWorked, basic: i.basicPay, trips: i.tripPay, ot: i.otPay,
        other: i.otherTaxable + i.otherNonTaxable + i.thirteenthMonth, gross: i.gross, sss: i.sssEe, phic: i.phicEe, hdmf: i.hdmfEe, tax: i.withholdingTax,
        loans: i.loanDeductions + i.otherDeductions, net: i.netPay, er: i.sssEr + i.ec + i.phicEr + i.hdmfEr,
      })), f.q);
      const cols: Column[] = [{ key: "payDate", label: "Pay date", type: "date" }, { key: "name", label: "Employee" }, { key: "position", label: "Position" }, { key: "days", label: "Days", type: "int" },
        { key: "basic", label: "Basic", type: "money" }, { key: "trips", label: "Trip pay", type: "money" }, { key: "ot", label: "Overtime", type: "money" }, { key: "other", label: "Other / 13th", type: "money" },
        { key: "gross", label: "Gross", type: "money" }, { key: "sss", label: "SSS", type: "money" }, { key: "phic", label: "PhilHealth", type: "money" }, { key: "hdmf", label: "Pag-IBIG", type: "money" },
        { key: "tax", label: "W/tax", type: "money" }, { key: "loans", label: "Loans/other", type: "money" }, { key: "net", label: "Net pay", type: "money" }, { key: "er", label: "Employer share", type: "money" }];
      const totals: Record<string, unknown> = { payDate: "Total" };
      for (const c of cols.slice(4)) totals[c.key] = sumKey(rows, c.key);
      return { title: "Payroll Register", subtitle: rangeText(f), columns: cols, rows, totals, notes: ["Finalized pay runs only, by pay date."] };
    },
  },
  {
    slug: "remittances", group: "Payroll", permission: "payroll", title: "Government Contributions & Withholding Tax", description: "SSS, PhilHealth, Pag-IBIG and BIR amounts per employee for a month.", filters: ["date", "search"], defaultRange: "month",
    run: async (f) => {
      const r = await remittanceSummary(f.range.from.slice(0, 7));
      const rows = searchRows(r.rows.map((x) => ({ ...x })), f.q);
      return {
        title: "Government Contributions & Withholding Tax", subtitle: `Month of ${formatMonth(r.month)} (pay dates)`, rows,
        columns: [{ key: "name", label: "Employee" }, { key: "sssNo", label: "SSS no." }, { key: "philhealthNo", label: "PhilHealth no." }, { key: "pagibigNo", label: "Pag-IBIG no." }, { key: "tin", label: "TIN" },
          { key: "gross", label: "Gross", type: "money" }, { key: "sssEe", label: "SSS EE", type: "money" }, { key: "sssEr", label: "SSS ER", type: "money" }, { key: "ec", label: "EC", type: "money" },
          { key: "phicEe", label: "PH EE", type: "money" }, { key: "phicEr", label: "PH ER", type: "money" }, { key: "hdmfEe", label: "HDMF EE", type: "money" }, { key: "hdmfEr", label: "HDMF ER", type: "money" }, { key: "tax", label: "W/tax", type: "money" }],
        totals: { name: "Total", ...r.totals },
        notes: r.agencies.map((a) => `${a.agency}: remit PHP ${(a.total / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} (${a.form})`),
      };
    },
  },
  {
    slug: "thirteenth-month", group: "Payroll", permission: "payroll", title: "13th Month Pay Report", description: "13th month due (1/12 of basic pay), paid and balance per employee.", filters: ["year", "search"],
    run: async (f) => {
      const year = f.year ?? Number(todayISO().slice(0, 4));
      const rows = searchRows((await yearEnd(year)).map((r) => ({ name: r.name, basic: r.basic, due: r.thirteenthDue, paid: r.thirteenthPaid, balance: r.thirteenthBalance })), f.q);
      return { title: `13th Month Pay ${year}`, subtitle: `Calendar year ${year}`, rows,
        columns: [{ key: "name", label: "Employee" }, { key: "basic", label: "Basic pay earned", type: "money" }, { key: "due", label: "13th month due", type: "money" }, { key: "paid", label: "Paid", type: "money" }, { key: "balance", label: "Balance", type: "money" }],
        totals: { name: "Total", basic: sumKey(rows, "basic"), due: sumKey(rows, "due"), paid: sumKey(rows, "paid"), balance: sumKey(rows, "balance") } };
    },
  },
  {
    slug: "tax-2316", group: "Payroll", permission: "payroll", title: "Year-end Tax Annualization (2316)", description: "Annual compensation, non-taxable amounts, tax due vs. withheld per employee.", filters: ["year", "search"],
    run: async (f) => {
      const year = f.year ?? Number(todayISO().slice(0, 4));
      const rows = searchRows((await yearEnd(year)).map((r) => ({ name: r.name, tin: r.tin, gross: r.gross, nonTaxable: r.nonTaxableTotal, taxable: r.taxable, taxDue: r.taxDue, withheld: r.withheld, difference: r.difference })), f.q);
      return { title: `Year-end Tax Annualization ${year}`, subtitle: "Figures for BIR Form 2316", rows,
        columns: [{ key: "name", label: "Employee" }, { key: "tin", label: "TIN" }, { key: "gross", label: "Gross compensation", type: "money" }, { key: "nonTaxable", label: "Non-taxable", type: "money" },
          { key: "taxable", label: "Taxable", type: "money" }, { key: "taxDue", label: "Tax due", type: "money" }, { key: "withheld", label: "Withheld", type: "money" }, { key: "difference", label: "To withhold / (refund)", type: "money" }],
        totals: { name: "Total", gross: sumKey(rows, "gross"), taxable: sumKey(rows, "taxable"), taxDue: sumKey(rows, "taxDue"), withheld: sumKey(rows, "withheld"), difference: sumKey(rows, "difference") } };
    },
  },
];

export const getReport = (slug: string) => REPORTS.find((r) => r.slug === slug);

export function filtersFromParams(def: ReportDef, p: URLSearchParams): ReportFilters {
  const range = resolveRange(p.get("range") ?? def.defaultRange, p.get("from") ?? undefined, p.get("to") ?? undefined);
  // explicit from/to without a preset (e.g. links from other pages) → custom range
  const from = p.get("from"), to = p.get("to");
  const r = !p.get("range") && (isISODate(from) || isISODate(to)) ? resolveRange("custom", from ?? undefined, to ?? undefined) : range;
  return {
    range: r,
    vehicle: ["NFS", "NEP", "NIG", "SHARED"].includes(p.get("vehicle") ?? "") ? p.get("vehicle")! : undefined,
    categoryId: p.get("categoryId") || undefined,
    q: p.get("q")?.trim() || undefined,
    year: Number(p.get("year")) || undefined,
    status: p.get("status") || undefined,
  };
}

/** Formats a cell for screen / PDF. */
export function formatCell(v: unknown, type?: ColType): string {
  if (v === null || v === undefined || v === "") return "";
  switch (type) {
    case "money": return (Number(v) / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "date": return isISODate(String(v)) ? formatDate(String(v)) : String(v);
    case "int": return Number(v).toLocaleString("en-PH");
    case "pct": return `${(Number(v) * 100).toFixed(1)}%`;
    default: return String(v);
  }
}

