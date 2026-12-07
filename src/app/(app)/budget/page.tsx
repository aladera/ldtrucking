import Link from "next/link";
import { Pencil, Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { budgetData } from "@/lib/server/queries/ledgers";
import { expensesByMonth, expensesByWeek } from "@/lib/server/queries/summary";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, formatMonth, monthKey, todayISO, addDays } from "@/lib/dates";
import { centsInput, peso } from "@/lib/money";
import { Card, PageHeader, Money, Alert, Badge, KpiCard, EmptyState, SourceBadge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { saveBudgetEntryAction, deleteBudgetEntryAction, saveBeginningAction } from "./actions";
import { budgetFields } from "./fields";
import clsx from "clsx";

export const metadata = { title: "Budget Management" };

export default async function BudgetPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const b = await budgetData();
  const t = b.totals;
  const start = b.beginningDate ?? b.ledger[0]?.date ?? `${todayISO().slice(0, 4)}-01-01`;
  const [actualByMonth, weekly] = await Promise.all([expensesByMonth(start, todayISO()), expensesByWeek(addDays(todayISO(), -7 * 12), todayISO())]);

  // Monthly monitoring: allocations and recorded weekly expenses per month, with expense-log actuals
  const months = [...new Set([...b.ledger.map((r) => monthKey(r.date)), ...actualByMonth.keys()])].sort();
  const monthly = months.map((m) => {
    const rows = b.ledger.filter((r) => monthKey(r.date) === m);
    const allocated = rows.filter((r) => r.type !== "WEEKLY_EXPENSE").reduce((a, r) => a + r.amount, 0);
    const spent = rows.filter((r) => r.type === "WEEKLY_EXPENSE").reduce((a, r) => a + r.amount, 0);
    const last = rows[rows.length - 1];
    return { m, allocated, spent, actual: actualByMonth.get(m) ?? 0, endRemaining: last?.remaining ?? null };
  });
  const flagged = b.ledger.filter((r) => r.varianceFlag);
  const saved = sp(params, "saved");

  return (
    <>
      <PageHeader title="Budget Management" subtitle="Remaining Budget = Beginning Balance + Budget Allocations − Weekly Expenses"
        actions={<Link className="btn-secondary" href="/reports/budget"><Download className="h-4 w-4" />Budget utilization report</Link>} />
      {saved && <div className="mb-4"><Alert level="success">Budget updated — balances recalculated.</Alert></div>}
      {t.overBudget && <div className="mb-4"><Alert level="danger">Expenses exceed the allocated budget by {peso(-t.remaining)}.</Alert></div>}
      {!t.overBudget && t.utilization >= 0.9 && t.allocated > 0 && <div className="mb-4"><Alert level="warning">{(t.utilization * 100).toFixed(1)}% of the allocated budget has been used.</Alert></div>}
      {flagged.length > 0 && <div className="mb-4"><Alert level="warning">{flagged.length} row(s) where the source ledger&apos;s stated balance differs from the calculated balance — see the Variance column.</Alert></div>}

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Beginning balance" value={t.beginning} hint={b.beginningDate ? `as of ${formatDate(b.beginningDate)}` : "Not set"} />
        <KpiCard label="Cumulative budget allocated" value={t.allocated} tone="in" />
        <KpiCard label="Cumulative expenses" value={t.expenses} tone="out" />
        <KpiCard label="Remaining budget" value={t.remaining} warn={t.overBudget} />
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Budget utilization</p>
          <p className={clsx("mt-2 text-2xl font-semibold tabular-nums", t.utilization > 1 ? "text-out" : "text-slate-900")}>{(t.utilization * 100).toFixed(1)}%</p>
          <div className="mt-2 h-2 rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(t.utilization * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className={clsx("h-2 rounded-full", t.utilization > 1 ? "bg-expense-600" : t.utilization > 0.9 ? "bg-amber-500" : "bg-income-600")} style={{ width: `${Math.min(100, t.utilization * 100)}%` }} />
          </div>
        </div>
      </div>

      {editable && (
        <div className="mb-4 grid gap-4 lg:grid-cols-3">
          <details className="card p-4 lg:col-span-2" open={b.ledger.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add allocation, weekly expense or adjustment</summary>
            <div className="mt-4"><SimpleForm action={saveBudgetEntryAction} fields={budgetFields} initial={{ date: todayISO(), type: "WEEKLY_EXPENSE" }} submitLabel="Add entry" /></div>
          </details>
          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">Beginning balance</summary>
            <div className="mt-4"><SimpleForm action={saveBeginningAction} columns={1} compact submitLabel="Save beginning balance"
              initial={{ budgetBeginningBalance: centsInput(b.beginning), budgetBeginningDate: b.beginningDate ?? "" }}
              fields={[{ name: "budgetBeginningBalance", label: "Beginning balance", type: "money", required: true }, { name: "budgetBeginningDate", label: "As of", type: "date", required: true }]} /></div>
          </details>
        </div>
      )}

      <Card title="Budget allocation & expense history" bodyClass="">
        {b.ledger.length === 0 ? <EmptyState title="No budget entries yet" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Date</th><th>Coverage</th><th className="text-right">Allocation</th><th className="text-right">Weekly expense</th><th className="text-right">Cum. allocated</th><th className="text-right">Cum. expenses</th><th className="text-right">Remaining</th><th className="text-right">Source balance</th><th className="text-right">Variance</th><th>Remarks</th><th className="no-print"></th></tr></thead>
            <tbody>
              {b.beginningDate !== null && <tr className="bg-slate-50"><td>{formatDate(b.beginningDate)}</td><td colSpan={1} className="font-medium">Beginning balance</td><td className="num"><Money value={b.beginning} tone="in" /></td><td></td><td className="num"><Money value={b.beginning} /></td><td className="num"><Money value={0} /></td><td className="num font-semibold"><Money value={b.beginning} /></td><td colSpan={4}></td></tr>}
              {b.ledger.map((r) => (
                <tr key={r.id} className={clsx(r.remaining < 0 && "bg-red-50/60")}>
                  <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                  <td className="whitespace-nowrap text-xs">{r.dateCoverage ?? "—"} {r.type === "ADJUSTMENT" && <Badge color="amber">Adjustment</Badge>} <SourceBadge source={r.source} /></td>
                  <td className="num">{r.type !== "WEEKLY_EXPENSE" ? <Money value={r.amount} tone="in" /> : ""}</td>
                  <td className="num">{r.type === "WEEKLY_EXPENSE" ? <Money value={r.amount} tone="out" /> : ""}</td>
                  <td className="num"><Money value={r.cumulativeAllocated} /></td>
                  <td className="num"><Money value={r.cumulativeExpenses} /></td>
                  <td className={clsx("num font-semibold", r.remaining < 0 && "text-out")}><Money value={r.remaining} /></td>
                  <td className="num"><Money value={r.statedBalance} /></td>
                  <td className="num">{r.variance === null ? "" : r.varianceFlag ? <span className="font-semibold text-out">{peso(r.variance)}</span> : <Badge color="green">OK</Badge>}</td>
                  <td className="max-w-xs text-xs text-slate-500">{r.remarks}</td>
                  <td className="no-print whitespace-nowrap">{editable && <><Link href={`/budget/${r.id}`} className="btn-ghost btn-sm" aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Link><DeleteButton action={deleteBudgetEntryAction} id={r.id} label="" confirmText="Delete?" /></>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Monthly budget monitoring (actual vs. budget)" bodyClass="">
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Month</th><th className="text-right">Allocated</th><th className="text-right">Weekly expenses</th><th className="text-right">Expense log actual</th><th className="text-right">Over / (under)</th></tr></thead>
            <tbody>{monthly.map((r) => (
              <tr key={r.m}><td>{formatMonth(r.m)}</td><td className="num"><Money value={r.allocated} tone="in" /></td><td className="num"><Money value={r.spent} tone="out" /></td><td className="num"><Money value={r.actual} /></td>
                <td className={clsx("num", r.actual > r.allocated && r.allocated > 0 && "font-semibold text-out")}>{r.allocated ? peso(r.actual - r.allocated) : "—"}</td></tr>))}
            </tbody>
          </table></div>
          <p className="px-4 py-2 text-xs text-slate-500">“Weekly expenses” are the amounts recorded against the budget; “Expense log actual” is the sum of every expense entered in the Expenses module for that month.</p>
        </Card>
        <Card title="Weekly expense monitoring (last 12 weeks, from the Expense Log)" bodyClass="">
          {weekly.length === 0 ? <EmptyState title="No expenses in the last 12 weeks" /> : (
            <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Week</th><th className="text-right">Expenses</th></tr></thead>
              <tbody>{weekly.map((w) => <tr key={w.weekStart}><td>{formatDate(w.weekStart)} – {formatDate(w.weekEnd)}</td><td className="num"><Money value={w.total} tone="out" /></td></tr>)}</tbody>
            </table></div>
          )}
        </Card>
      </div>
    </>
  );
}
