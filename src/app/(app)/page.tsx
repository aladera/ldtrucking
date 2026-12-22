import Link from "next/link";
import { requirePage } from "@/lib/server/auth";
import { dashboardData } from "@/lib/server/queries/summary";
import { resolveRange, formatDate, formatMonth, todayISO } from "@/lib/dates";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { Card, KpiCard, PageHeader, Alert } from "@/components/ui";
import { DateRangeFilter } from "@/components/client";
import { CashInOutChart, NetCashFlowChart, CategoryDonut, VehicleChart, BudgetVsActualChart, BalanceTrendChart, TopCategoriesChart } from "@/components/Charts";
import { centsToNumber, peso } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listEmployeeProfiles } from "@/lib/server/employees";
import { expiryAlerts } from "@/lib/employees";
import { remittanceAlerts } from "@/lib/server/remittance";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const range = resolveRange(sp(params, "range"), sp(params, "from"), sp(params, "to"));
  const [d, emps, remits] = await Promise.all([
    dashboardData(range),
    can(user.role, "employees") ? listEmployeeProfiles({ status: "active" }) : Promise.resolve([]),
    can(user.role, "payroll") ? remittanceAlerts(todayISO()) : Promise.resolve([]),
  ]);
  // Government remittances that are overdue or due within 7 days (payroll users only)
  for (const x of [...remits].reverse()) d.alerts.unshift({ level: x.state === "overdue" ? "danger" : "warning", text: `${x.agency} contributions for ${formatMonth(x.month)} (${peso(x.total)}) ${x.state === "overdue" ? "were due" : "are due"} on ${formatDate(x.due)} and are not marked paid.`, href: `/payroll/remittances?month=${x.month}#${x.key}` });
  // Licenses and clearances that have lapsed or lapse within 30 days (only for users who can see employee records)
  const docs = expiryAlerts(emps, todayISO());
  const expired = docs.filter((x) => x.state === "expired"), soon = docs.filter((x) => x.state === "soon");
  const who = (xs: typeof docs) => xs.slice(0, 2).map((x) => `${x.name} – ${x.label}`).join("; ") + (xs.length > 2 ? `; +${xs.length - 2} more` : "");
  if (soon.length) d.alerts.unshift({ level: "warning", text: `${soon.length} employee license/clearance(s) expire within 30 days: ${who(soon)}.`, href: "/employees" });
  if (expired.length) d.alerts.unshift({ level: "danger", text: `${expired.length} employee license/clearance(s) have expired: ${who(expired)}.`, href: "/employees" });
  const k = d.kpis;
  const n = (xs: { [k: string]: unknown }[], keys: string[]) => xs.map((x) => Object.fromEntries(Object.entries(x).map(([kk, v]) => [kk, keys.includes(kk) ? centsToNumber(v as number) : v])));
  const cf = n(d.cashflow, ["cashIn", "cashOut", "net", "running", "budget"]) as never[];

  return (
    <>
      <PageHeader
        title="Financial Dashboard"
        subtitle={<>{range.label} · {formatDate(range.from)} – {formatDate(range.to)}</>}
        actions={<DateRangeFilter />}
      />

      {d.alerts.length > 0 && (
        <div className="mb-6 grid gap-2 md:grid-cols-2">
          {d.alerts.slice(0, 8).map((a, i) => (
            <Link key={i} href={a.href}><Alert level={a.level}>{a.text}</Alert></Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard label="Total Cash In / Collections" value={k.totalCashIn} tone="in" hint="Net amounts collected in the period" href="/cash-in" />
        <KpiCard label="Total Expenses" value={k.totalExpenses} tone="out" hint="All recorded expenses in the period" href="/expenses" />
        <KpiCard label="Net Cash Flow" value={k.net} tone={k.net >= 0 ? "in" : "out"} warn={k.net < 0} hint="Cash In − Expenses" />
        <KpiCard label="Current Bank Balance" value={k.bankBalance} warn={(k.bankBalance ?? 0) < 0} hint={k.bankAccountName ? `${k.bankAccountName} · from the bank ledger` : "No bank account set up yet"} href="/bank" />
        <KpiCard label="Available Budget" value={k.availableBudget} warn={k.availableBudget < 0} hint={`${(k.budgetUtilization * 100).toFixed(1)}% of allocated budget used`} href="/budget" />
        <KpiCard label="Total Fuel Expenses" value={k.fuel} tone="out" hint={k.totalExpenses ? `${((k.fuel / k.totalExpenses) * 100).toFixed(1)}% of expenses` : undefined} />
        <KpiCard label="Total Maintenance Expenses" value={k.maintenance} tone="out" hint={k.totalExpenses ? `${((k.maintenance / k.totalExpenses) * 100).toFixed(1)}% of expenses` : undefined} />
        <KpiCard label="Outstanding Collections" value={k.outstanding} warn={k.outstandingCount > 0}
          hint={`${k.outstandingCount} open billing(s)${k.unknownAmountCount ? ` · ${k.unknownAmountCount} without a billed amount yet` : ""}`} href="/cash-in?status=Overdue" />
        <KpiCard label="Average Monthly Expenses" value={k.avgMonthly} tone="out" hint={`Over ${k.monthsWithExpenses} month(s) with expenses`} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="Monthly Cash In vs. Cash Out"><div className="h-72"><CashInOutChart data={cf} /></div></Card>
        <Card title="Monthly Net Cash Flow"><div className="h-72"><NetCashFlowChart data={cf} /></div></Card>
        <Card title="Expense Breakdown by Category"><div className="min-h-48"><CategoryDonut data={d.categoryBreakdown.map((c) => ({ ...c, value: centsToNumber(c.value) }))} /></div></Card>
        <Card title="Expenses by Vehicle">
          <div className="h-64"><VehicleChart data={d.byVehicle.map((v) => ({ vehicle: v.vehicle, fuel: centsToNumber(v.fuel), maintenance: centsToNumber(v.maintenance), other: centsToNumber(v.other) }))} /></div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {d.byVehicle.map((v) => <div key={v.vehicle} className="rounded bg-slate-50 px-2 py-1"><span className="text-slate-500">{v.vehicle === "SHARED" ? "Shared" : v.vehicle}</span><br /><span className="font-semibold tabular-nums">{peso(v.total)}</span></div>)}
          </div>
        </Card>
        <Card title="Monthly Budget vs. Actual Expenses"><div className="h-72"><BudgetVsActualChart data={cf} /></div></Card>
        <Card title="Cash (Bank) Balance Trend"><div className="h-72"><BalanceTrendChart data={d.bankTrend.map((b) => ({ ...b, balance: centsToNumber(b.balance) }))} /></div></Card>
        <Card title="Top 5 Expense Categories" className="lg:col-span-2"><div className="h-64"><TopCategoriesChart data={d.top5.map((c) => ({ ...c, value: centsToNumber(c.value) }))} /></div></Card>
      </div>
      <p className="mt-4 text-xs text-slate-500">
        All figures are calculated live from the recorded transactions. Collections count when received; the bank balance moves only when a deposit is recorded in Bank Cash Flow.
      </p>
    </>
  );
}
