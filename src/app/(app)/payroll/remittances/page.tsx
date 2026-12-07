import Link from "next/link";
import { Download } from "lucide-react";
import { remittances } from "@/lib/server/payroll";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatMonth, todayISO, addMonths, monthKey } from "@/lib/dates";
import { Card, Money, EmptyState, Alert } from "@/components/ui";
import { PrintButton } from "@/components/client";

export const metadata = { title: "Contributions & remittances" };

export default async function RemittancesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp(params, "month") ?? "") ? sp(params, "month")! : monthKey(todayISO());
  const r = await remittances(month);
  const prev = monthKey(addMonths(`${month}-01`, -1)), next = monthKey(addMonths(`${month}-01`, 1));
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link className="btn-secondary" href={`?month=${prev}`}>← {formatMonth(prev)}</Link>
        <form method="get" className="flex gap-2"><input type="month" name="month" defaultValue={month} className="input w-auto" aria-label="Month" /><button className="btn-secondary">Show</button></form>
        <Link className="btn-secondary" href={`?month=${next}`}>{formatMonth(next)} →</Link>
        <span className="flex-1" />
        <PrintButton />
        <Link className="btn-secondary" href={`/reports/remittances?from=${month}-01&to=${month}-28`}><Download className="h-4 w-4" />Excel / PDF</Link>
      </div>
      <h2 className="text-lg font-semibold">Government remittances — {formatMonth(month)}</h2>
      <Alert level="info">Totals of finalized pay runs whose pay date falls in {formatMonth(month)}. SSS, PhilHealth and Pag-IBIG are usually due in the following month (deadlines depend on your employer number). BIR Form 1601-C is due by the 10th of the following month.</Alert>
      <Card title="Amounts to remit per agency" bodyClass="">
        <table className="tbl">
          <thead><tr><th>Agency</th><th className="text-right">Employee share</th><th className="text-right">Employer share</th><th className="text-right">Total to remit</th><th>Filing / payment</th></tr></thead>
          <tbody>{r.agencies.map((a) => (
            <tr key={a.agency}><td className="font-medium">{a.agency}</td><td className="num"><Money value={a.employee} /></td><td className="num"><Money value={a.employer || null} /></td><td className="num font-semibold"><Money value={a.total} /></td><td className="text-xs text-slate-500">{a.form}</td></tr>))}
            <tr className="bg-slate-50 font-semibold"><td>Total</td><td className="num"><Money value={r.agencies.reduce((s, a) => s + a.employee, 0)} /></td><td className="num"><Money value={r.agencies.reduce((s, a) => s + a.employer, 0)} /></td><td className="num"><Money value={r.agencies.reduce((s, a) => s + a.total, 0)} /></td><td></td></tr>
          </tbody>
        </table>
      </Card>
      <Card title="Per employee" bodyClass="">
        {r.rows.length === 0 ? <EmptyState title="No finalized pay runs this month" /> : (
          <div className="table-wrap"><table className="tbl text-xs">
            <thead><tr><th>Employee</th><th>SSS no.</th><th className="text-right">Gross</th><th className="text-right">SSS EE</th><th className="text-right">SSS ER</th><th className="text-right">EC</th><th className="text-right">PH EE</th><th className="text-right">PH ER</th><th className="text-right">HDMF EE</th><th className="text-right">HDMF ER</th><th className="text-right">W/tax</th></tr></thead>
            <tbody>{r.rows.map((x) => (
              <tr key={String(x.name)}><td className="font-medium">{x.name}</td><td>{x.sssNo ?? <span className="text-amber-600">missing</span>}</td>
                {(["gross", "sssEe", "sssEr", "ec", "phicEe", "phicEr", "hdmfEe", "hdmfEr", "tax"] as const).map((k) => <td key={k} className="num"><Money value={Number(x[k])} /></td>)}</tr>))}
              <tr className="bg-slate-50 font-semibold"><td colSpan={2}>Total</td>{(["gross", "sssEe", "sssEr", "ec", "phicEe", "phicEr", "hdmfEe", "hdmfEr", "tax"] as const).map((k) => <td key={k} className="num"><Money value={r.totals[k]} /></td>)}</tr>
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
