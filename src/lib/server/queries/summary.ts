import { and, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, type Cents } from "@/lib/money";
import { addDays, monthsBetween, monthKey, todayISO, type DateRange } from "@/lib/dates";
import { monthlyCashFlow } from "@/lib/finance";
import { expenseAggregates, listCategories } from "./expenses";
import { allCashIns, cashInTotals, collectionsByMonth } from "./cashin";
import { bankLedger, budgetData, getDefaultBankAccount, odometerData, vatData } from "./ledgers";
import { viewFilter, VEHICLE_ASSIGNMENTS } from "./common";

const SALARY = ["Base Salary", "Overtime Pay", "Double Trip Pay", "Training Fee"];

/** Earliest and latest dated activity, used to clamp open-ended ranges for charts. */
async function dataSpan(): Promise<{ min: string | null; max: string | null }> {
  const e = schema.expenses, c = schema.cashIns;
  const [a] = await db.select({ min: sql<string | null>`to_char(min(${e.date}),'YYYY-MM-DD')`, max: sql<string | null>`to_char(max(${e.date}),'YYYY-MM-DD')` }).from(e).where(await viewFilter(e.source));
  const [b] = await db.select({ min: sql<string | null>`to_char(min(${c.date}),'YYYY-MM-DD')`, max: sql<string | null>`to_char(max(${c.date}),'YYYY-MM-DD')` }).from(c).where(await viewFilter(c.source));
  const mins = [a.min, b.min].filter(Boolean) as string[], maxs = [a.max, b.max].filter(Boolean) as string[];
  return { min: mins.sort()[0] ?? null, max: maxs.sort().at(-1) ?? null };
}

export async function chartMonths(range: DateRange): Promise<string[]> {
  const span = await dataSpan();
  let from = range.from, to = range.to;
  if (span.min && from < span.min) from = span.min;
  const ceiling = [span.max ?? range.to, todayISO()].sort().at(-1)!;
  if (to > ceiling) to = ceiling;
  if (from > to) return [monthKey(range.from)];
  return monthsBetween(from, to);
}

export async function dashboardData(range: DateRange) {
  const [agg, collMap, cashIns, budget, vat, odo, acct, months, cats] = await Promise.all([
    expenseAggregates(range.from, range.to),
    collectionsByMonth(range.from, range.to),
    allCashIns(),
    budgetData(),
    vatData(),
    odometerData(),
    getDefaultBankAccount(),
    chartMonths(range),
    listCategories(),
  ]);
  const ledger = acct ? await bankLedger(acct.id) : null;

  const totalExpenses = agg.reduce((a, r) => a + r.total, 0);
  const totalCashIn = [...collMap.values()].reduce((a, v) => a + v, 0);
  const byCat = new Map<string, Cents>();
  const byVeh = new Map<string, { fuel: Cents; maintenance: Cents; other: Cents; total: Cents }>();
  const expByMonth = new Map<string, Cents>();
  for (const r of agg) {
    byCat.set(r.categoryName, (byCat.get(r.categoryName) ?? 0) + r.total);
    expByMonth.set(r.month, (expByMonth.get(r.month) ?? 0) + r.total);
    const v = byVeh.get(r.vehicle) ?? { fuel: 0, maintenance: 0, other: 0, total: 0 };
    if (r.categoryName === "Fuel") v.fuel += r.total; else if (r.categoryName === "Maintenance & Repairs") v.maintenance += r.total; else v.other += r.total;
    v.total += r.total;
    byVeh.set(r.vehicle, v);
  }
  const monthsWithExpenses = new Set(agg.filter((r) => r.total !== 0).map((r) => r.month)).size;
  const ct = cashInTotals(cashIns);

  // Budget allocations per month for "Budget vs Actual"
  const allocByMonth = new Map<string, Cents>();
  for (const r of budget.ledger) if (r.type !== "WEEKLY_EXPENSE") allocByMonth.set(monthKey(r.date), (allocByMonth.get(monthKey(r.date)) ?? 0) + r.amount);

  const cashflow = monthlyCashFlow(months, collMap, expByMonth);
  const orderedCats = cats.map((c) => c.name);
  const categoryBreakdown = [...byCat].filter(([, v]) => v !== 0).sort((a, b) => orderedCats.indexOf(a[0]) - orderedCats.indexOf(b[0])).map(([name, value]) => ({ name, value }));

  // Bank balance trend: end-of-month balance (plus every movement when the range is short)
  const bankTrend: { label: string; balance: Cents }[] = [];
  if (ledger) {
    const rowsInRange = ledger.ledger.filter((r) => r.date >= range.from && r.date <= range.to);
    if (months.length <= 2) {
      for (const r of rowsInRange) bankTrend.push({ label: r.date, balance: r.balance });
    } else {
      for (const m of months) {
        const upto = ledger.ledger.filter((r) => monthKey(r.date) <= m);
        if (!upto.length && ledger.account.openingDate.slice(0, 7) > m) continue;
        bankTrend.push({ label: m, balance: upto.length ? upto[upto.length - 1].balance : ledger.opening });
      }
    }
  }

  const alerts: { level: "danger" | "warning" | "info"; text: string; href: string }[] = [];
  if (ledger && ledger.current < 0) alerts.push({ level: "danger", text: "Bank balance is negative.", href: "/bank" });
  if (budget.totals.overBudget) alerts.push({ level: "danger", text: "Expenses exceed the allocated budget.", href: "/budget" });
  else if (budget.totals.utilization > 0.9 && budget.totals.allocated > 0) alerts.push({ level: "warning", text: `Budget is ${(budget.totals.utilization * 100).toFixed(0)}% used.`, href: "/budget" });
  const flaggedBudget = budget.ledger.filter((r) => r.varianceFlag).length;
  if (flaggedBudget) alerts.push({ level: "warning", text: `${flaggedBudget} budget row(s) differ from the source balance.`, href: "/budget" });
  for (const v of vat.rows) {
    if (v.alert === "overdue") alerts.push({ level: "danger", text: `VAT Q${v.quarter} ${v.year} is past due (${v.status}).`, href: "/vat" });
    else if (v.alert === "due-soon") alerts.push({ level: "warning", text: `VAT Q${v.quarter} ${v.year} is due ${v.dueDate}.`, href: "/vat" });
    else if (v.status === "Paid - Variance") alerts.push({ level: "warning", text: `VAT Q${v.quarter} ${v.year} was paid with a variance.`, href: "/vat" });
  }
  const overdue = cashIns.filter((r) => !r.excluded && r.status === "Overdue").length;
  if (overdue) alerts.push({ level: "warning", text: `${overdue} billing collection(s) overdue.`, href: "/cash-in?status=Overdue" });
  const odoFlags = odo.reduce((a, v) => a + v.summary.flagged, 0);
  if (odoFlags) alerts.push({ level: "warning", text: `${odoFlags} odometer reading(s) need checking.`, href: "/odometer" });
  if (ct.excludedCount) alerts.push({ level: "info", text: `${ct.excludedCount} collection(s) excluded from totals pending review.`, href: "/cash-in" });

  return {
    kpis: {
      totalCashIn, totalExpenses, net: totalCashIn - totalExpenses,
      bankBalance: ledger?.current ?? null, bankAccountName: acct?.name ?? null,
      availableBudget: budget.totals.remaining, budgetUtilization: budget.totals.utilization,
      fuel: byCat.get("Fuel") ?? 0, maintenance: byCat.get("Maintenance & Repairs") ?? 0,
      outstanding: ct.outstanding, outstandingCount: ct.outstandingCount, unknownAmountCount: ct.unknownAmountCount,
      avgMonthly: monthsWithExpenses ? Math.round(totalExpenses / monthsWithExpenses) : 0, monthsWithExpenses,
    },
    cashflow: cashflow.map((r) => ({ ...r, budget: allocByMonth.get(r.month) ?? 0 })),
    categoryBreakdown,
    top5: [...categoryBreakdown].sort((a, b) => b.value - a.value).slice(0, 5),
    byVehicle: VEHICLE_ASSIGNMENTS.map((v) => ({ vehicle: v, ...(byVeh.get(v) ?? { fuel: 0, maintenance: 0, other: 0, total: 0 }) })),
    bankTrend,
    alerts,
  };
}

export async function monthlySummary(year: number) {
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const [agg, coll, cats] = await Promise.all([expenseAggregates(from, to), collectionsByMonth(from, to), listCategories()]);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const catNames = cats.map((c) => c.name);
  for (const r of agg) if (!catNames.includes(r.categoryName)) catNames.push(r.categoryName);
  const grid = catNames.map((name) => {
    const values = months.map((m) => agg.filter((r) => r.categoryName === name && r.month === m).reduce((a, r) => a + r.total, 0));
    return { category: name, values, total: values.reduce((a, b) => a + b, 0) };
  }).filter((r) => r.total !== 0 || cats.find((c) => c.name === r.category)?.active);
  const monthTotals = months.map((_, i) => grid.reduce((a, r) => a + r.values[i], 0));
  const expByMonth = new Map(months.map((m, i) => [m, monthTotals[i]]));
  const cashflow = monthlyCashFlow(months, coll, expByMonth);
  return { year, months, grid, monthTotals, yearTotal: monthTotals.reduce((a, b) => a + b, 0), cashflow };
}

export async function availableYears(): Promise<number[]> {
  const e = schema.expenses, c = schema.cashIns;
  const rows = await db.execute<{ y: number }>(sql`select distinct extract(year from d)::int as y from (select date as d from ${e} union select date from ${c} where date is not null) t order by 1 desc`);
  const ys = rows.rows.map((r) => Number(r.y));
  const cy = Number(todayISO().slice(0, 4));
  return ys.length ? ys : [cy];
}

export async function vehicleSummary(from: string, to: string) {
  const agg = await expenseAggregates(from, to);
  const cats = await listCategories();
  const vehicles = VEHICLE_ASSIGNMENTS;
  const sumWhere = (v: string, pred: (cat: string) => boolean) => agg.filter((r) => r.vehicle === v && pred(r.categoryName)).reduce((a, r) => a + r.total, 0);
  const groups = [
    { label: "Fuel", pred: (c: string) => c === "Fuel" },
    { label: "Maintenance & Repairs", pred: (c: string) => c === "Maintenance & Repairs" },
    { label: "Salary allocation", pred: (c: string) => SALARY.includes(c) },
    { label: "Monthly Amortization", pred: (c: string) => c === "Monthly Amortization" },
    { label: "Parking Fees", pred: (c: string) => c === "Parking Fee" },
    { label: "Other expenses", pred: (c: string) => !["Fuel", "Maintenance & Repairs", "Monthly Amortization", "Parking Fee", ...SALARY].includes(c) },
  ];
  const summary = groups.map((g) => ({ label: g.label, values: vehicles.map((v) => sumWhere(v, g.pred)) }));
  const detail = cats.map((c) => ({ category: c.name, values: vehicles.map((v) => sumWhere(v, (n) => n === c.name)) })).filter((r) => r.values.some((x) => x !== 0));
  const totals = vehicles.map((v) => sumWhere(v, () => true));
  return { vehicles: [...vehicles], summary, detail, totals, grandTotal: totals.reduce((a, b) => a + b, 0) };
}

/** Expense log totals per month for budget vs actual on the budget page. */
export async function expensesByMonth(from: string, to: string) {
  const e = schema.expenses;
  const rows = await db.select({ m: sql<string>`to_char(${e.date},'YYYY-MM')`, t: sql<string>`sum(${e.amount})` })
    .from(e).where(and(await viewFilter(e.source), gte(e.date, from), lte(e.date, to))).groupBy(sql`1`);
  return new Map(rows.map((r) => [r.m, toCents(r.t)]));
}

/** Weekly expense-log totals (Mon–Sun) — used for weekly budget monitoring. */
export async function expensesByWeek(from: string, to: string) {
  const e = schema.expenses;
  const rows = await db.select({ w: sql<string>`to_char(date_trunc('week', ${e.date}),'YYYY-MM-DD')`, t: sql<string>`sum(${e.amount})` })
    .from(e).where(and(await viewFilter(e.source), gte(e.date, from), lte(e.date, to))).groupBy(sql`1`).orderBy(sql`1`);
  return rows.map((r) => ({ weekStart: r.w, weekEnd: addDays(r.w, 6), total: toCents(r.t) }));
}

