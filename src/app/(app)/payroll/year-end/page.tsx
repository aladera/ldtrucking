import Link from "next/link";
import { Download } from "lucide-react";
import { yearEnd, payrollYears } from "@/lib/server/payroll";
import { getSettings } from "@/lib/server/settings";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { todayISO } from "@/lib/dates";
import { peso } from "@/lib/money";
import { Card, Money, EmptyState, Alert, Badge } from "@/components/ui";
import { PrintButton } from "@/components/client";

export const metadata = { title: "13th month & year-end" };

export default async function YearEndPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const years = await payrollYears();
  const cy = Number(todayISO().slice(0, 4));
  const year = Number(sp(params, "year")) || years[0] || cy;
  const [rows, s] = await Promise.all([yearEnd(year), getSettings()]);
  const bal = rows.reduce((a, r) => a + r.thirteenthBalance, 0);
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center gap-2">
        <form method="get" className="flex gap-2"><select name="year" defaultValue={year} className="input w-auto" aria-label="Year">{[...new Set([cy, ...years])].sort((a, b) => b - a).map((y) => <option key={y}>{y}</option>)}</select><button className="btn-secondary">Show</button></form>
        <span className="flex-1" /><PrintButton />
        <Link className="btn-secondary" href={`/reports/thirteenth-month?year=${year}`}><Download className="h-4 w-4" />13th month report</Link>
        <Link className="btn-secondary" href={`/reports/tax-2316?year=${year}`}><Download className="h-4 w-4" />2316 summary</Link>
      </div>
      {bal > 0 && <Alert level="warning">{peso(bal)} of 13th-month pay is still due for {year}. It must be paid on or before December 24 — create a pay run with “Include 13th-month pay balance” ticked.</Alert>}
      <Card title={`13th-month pay ${year} (1/12 of basic pay earned)`} bodyClass="">
        {rows.length === 0 ? <EmptyState title="No employees" /> : (
          <div className="table-wrap"><table className="tbl text-sm">
            <thead><tr><th>Employee</th><th className="text-right">Basic pay earned</th><th className="text-right">13th month due</th><th className="text-right">Paid</th><th className="text-right">Balance</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.employeeId}><td>{r.name} {!r.active && <Badge>Inactive</Badge>}</td><td className="num"><Money value={r.basic} /></td><td className="num"><Money value={r.thirteenthDue} /></td><td className="num"><Money value={r.thirteenthPaid} /></td>
                <td className="num font-semibold">{r.thirteenthBalance ? peso(r.thirteenthBalance) : <Badge color="green">Paid</Badge>}</td></tr>))}
            </tbody>
          </table></div>
        )}
        <p className="px-4 py-2 text-xs text-slate-500">Basic pay = days worked × daily rate (overtime, trip pay and allowances are not part of basic pay for 13th-month purposes).</p>
      </Card>
      <Card title={`Year-end tax annualization ${year} (figures for BIR Form 2316)`} bodyClass="">
        <div className="table-wrap"><table className="tbl text-sm">
          <thead><tr><th>Employee</th><th>TIN</th><th className="text-right">Gross compensation</th><th className="text-right">Non-taxable</th><th className="text-right">Taxable</th><th className="text-right">Tax due</th><th className="text-right">Tax withheld</th><th className="text-right">Still to withhold / (refund)</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.employeeId}><td>{r.name}{r.isMinimumWageEarner && <> <Badge>MWE</Badge></>}</td><td className="text-xs">{r.tin ?? <span className="text-amber-600">missing</span>}</td>
              <td className="num"><Money value={r.gross} /></td><td className="num"><Money value={r.nonTaxableTotal} /></td><td className="num"><Money value={r.taxable} /></td>
              <td className="num"><Money value={r.taxDue} /></td><td className="num"><Money value={r.withheld} /></td>
              <td className={r.difference > 0 ? "num font-semibold text-out" : "num"}>{r.difference === 0 ? "—" : r.difference > 0 ? peso(r.difference) : `(${peso(-r.difference)})`}</td></tr>))}
          </tbody>
        </table></div>
        <p className="px-4 py-2 text-xs text-slate-500">Non-taxable = employee SSS/PhilHealth/Pag-IBIG + 13th month and other benefits up to {peso(s.payrollRates.thirteenthMonthExempt * 100)} + non-taxable pay (all pay of minimum wage earners). A positive difference is withheld from the last pay of the year; a negative one is refunded to the employee.</p>
      </Card>
    </div>
  );
}
