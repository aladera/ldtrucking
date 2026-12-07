import Link from "next/link";
import { Download } from "lucide-react";
import clsx from "clsx";
import { requirePage } from "@/lib/server/auth";
import { monthlySummary, availableYears } from "@/lib/server/queries/summary";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { MONTH_SHORT, todayISO } from "@/lib/dates";
import { centsToNumber, peso } from "@/lib/money";
import { Card, PageHeader, Money } from "@/components/ui";
import { PrintButton } from "@/components/client";
import { MonthlyCategoryChart, RunningCashFlowChart } from "@/components/Charts";

export const metadata = { title: "Monthly Summary" };

export default async function MonthlySummaryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePage();
  const params = await searchParams;
  const years = await availableYears();
  const year = Number(sp(params, "year")) || years[0] || Number(todayISO().slice(0, 4));
  const d = await monthlySummary(year);
  const lastActive = Math.max(0, ...d.monthTotals.map((t, i) => (t || d.cashflow[i].cashIn ? i : 0)));
  const a = Math.min(11, Math.max(0, Number(sp(params, "a") ?? lastActive - 1)));
  const b = Math.min(11, Math.max(0, Number(sp(params, "b") ?? lastActive)));
  const sorted = [...d.grid].sort((x, y) => y.total - x.total).map((r) => r.category);
  const chart = d.months.map((m, i) => {
    const row: Record<string, number | string> = { month: m };
    let other = 0;
    d.grid.forEach((g) => { if (sorted.indexOf(g.category) < 7) row[g.category] = centsToNumber(g.values[i]); else other += g.values[i]; });
    row.Other = centsToNumber(other);
    return row;
  });

  return (
    <>
      <PageHeader title="Monthly Financial Summary" subtitle={`Expenses by category, collections and net cash flow — ${year}`}
        actions={<>
          <form method="get" className="flex gap-2"><select name="year" defaultValue={year} className="input w-auto" aria-label="Year">{years.map((y) => <option key={y}>{y}</option>)}</select><button className="btn-secondary">Show</button></form>
          <PrintButton />
          <Link className="btn-secondary" href={`/reports/monthly-summary?year=${year}`}><Download className="h-4 w-4" />Export</Link>
        </>} />
      <Card title="Monthly expenses per category" bodyClass="">
        <div className="table-wrap"><table className="tbl text-xs">
          <thead><tr><th className="sticky left-0 bg-slate-50">Category</th>{MONTH_SHORT.map((m) => <th key={m} className="text-right">{m}</th>)}<th className="text-right">Year total</th></tr></thead>
          <tbody>
            {d.grid.map((r) => (
              <tr key={r.category}><td className="sticky left-0 bg-white font-medium">{r.category}</td>{r.values.map((v, i) => <td key={i} className="num">{v ? peso(v).replace("₱", "") : <span className="text-slate-300">–</span>}</td>)}<td className="num font-semibold">{peso(r.total)}</td></tr>
            ))}
            <tr className="bg-slate-50 font-semibold"><td className="sticky left-0 bg-slate-50">Total expenses</td>{d.monthTotals.map((v, i) => <td key={i} className="num text-out">{v ? peso(v).replace("₱", "") : "–"}</td>)}<td className="num text-out">{peso(d.yearTotal)}</td></tr>
            <tr><td className="sticky left-0 bg-white font-medium text-in">Collections</td>{d.cashflow.map((c, i) => <td key={i} className="num text-in">{c.cashIn ? peso(c.cashIn).replace("₱", "") : "–"}</td>)}<td className="num font-semibold text-in">{peso(d.cashflow.reduce((s, c) => s + c.cashIn, 0))}</td></tr>
            <tr><td className="sticky left-0 bg-white font-medium">Net cash flow</td>{d.cashflow.map((c, i) => <td key={i} className={clsx("num", c.net < 0 && "text-out")}>{c.net ? peso(c.net).replace("₱", "") : "–"}</td>)}<td className="num font-semibold">{peso(d.cashflow.reduce((s, c) => s + c.net, 0))}</td></tr>
            <tr><td className="sticky left-0 bg-white font-medium">Running cash flow balance</td>{d.cashflow.map((c, i) => <td key={i} className={clsx("num", c.running < 0 && "text-out")}>{peso(c.running).replace("₱", "")}</td>)}<td></td></tr>
          </tbody>
        </table></div>
        <p className="px-4 py-2 text-xs text-slate-500">Company-wide cash-flow view (collections by date received − expenses). It is separate from the Bank Cash Flow ledger, which tracks the actual bank account.</p>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Expenses by month and category"><div className="h-80"><MonthlyCategoryChart data={chart} categories={sorted} /></div></Card>
        <Card title="Running cash flow balance"><div className="h-80"><RunningCashFlowChart data={d.cashflow.map((c) => ({ ...c, cashIn: centsToNumber(c.cashIn), cashOut: centsToNumber(c.cashOut), net: centsToNumber(c.net), running: centsToNumber(c.running), budget: 0 }))} /></div></Card>
      </div>

      <Card title="Compare two months" className="mt-6" bodyClass="">
        <form method="get" className="no-print flex flex-wrap items-center gap-2 px-4 pt-4">
          <input type="hidden" name="year" value={year} />
          <select name="a" defaultValue={a} className="input w-auto" aria-label="First month">{MONTH_SHORT.map((m, i) => <option key={m} value={i}>{m} {year}</option>)}</select>
          <span className="text-sm text-slate-500">vs.</span>
          <select name="b" defaultValue={b} className="input w-auto" aria-label="Second month">{MONTH_SHORT.map((m, i) => <option key={m} value={i}>{m} {year}</option>)}</select>
          <button className="btn-secondary">Compare</button>
        </form>
        <div className="table-wrap mt-2"><table className="tbl">
          <thead><tr><th>Category</th><th className="text-right">{MONTH_SHORT[a]}</th><th className="text-right">{MONTH_SHORT[b]}</th><th className="text-right">Change</th><th className="text-right">%</th></tr></thead>
          <tbody>
            {[...d.grid.map((r) => ({ name: r.category, x: r.values[a], y: r.values[b] })), { name: "Total expenses", x: d.monthTotals[a], y: d.monthTotals[b] }, { name: "Collections", x: d.cashflow[a].cashIn, y: d.cashflow[b].cashIn }].map((r) => {
              const diff = r.y - r.x;
              return (
                <tr key={r.name} className={r.name === "Total expenses" ? "bg-slate-50 font-semibold" : ""}>
                  <td>{r.name}</td><td className="num"><Money value={r.x} /></td><td className="num"><Money value={r.y} /></td>
                  <td className={clsx("num", r.name !== "Collections" && diff > 0 && "text-out", r.name !== "Collections" && diff < 0 && "text-in")}>{diff > 0 ? "+" : ""}{peso(diff)}</td>
                  <td className="num text-xs">{r.x ? `${diff > 0 ? "+" : ""}${((diff / r.x) * 100).toFixed(1)}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
