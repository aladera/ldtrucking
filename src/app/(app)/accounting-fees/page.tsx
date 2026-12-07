import Link from "next/link";
import { Pencil, Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { feeData } from "@/lib/server/queries/ledgers";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, MONTH_NAMES, todayISO } from "@/lib/dates";
import { Card, PageHeader, Money, Badge, statusColor, Alert, KpiCard, EmptyState, SourceBadge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { saveFeeAction, deleteFeeAction } from "../vat/actions";
import { feeFields } from "../vat/fields";

export const metadata = { title: "Accounting Fees" };

export default async function FeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const all = await feeData();
  const years = [...new Set(all.rows.map((r) => r.year))].sort((a, b) => b - a);
  const year = Number(sp(params, "year")) || years[0] || Number(todayISO().slice(0, 4));
  const d = await feeData(year);
  return (
    <>
      <PageHeader title="Accounting Fee Ledger" subtitle={`Monthly professional / accounting fees — ${year}`}
        actions={<>
          {years.length > 1 && <form method="get" className="flex gap-2"><select name="year" defaultValue={year} className="input w-auto">{years.map((y) => <option key={y}>{y}</option>)}</select><button className="btn-secondary">Show</button></form>}
          <Link className="btn-secondary" href={`/reports/accounting-fees?from=${year}-01-01&to=${year}-12-31`}><Download className="h-4 w-4" />Fee report</Link>
        </>} />
      {sp(params, "saved") && <div className="mb-4"><Alert level="success">Fee record saved.</Alert></div>}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <KpiCard label={`Total fees ${year}`} value={d.total} tone="out" />
        <KpiCard label="Paid" value={d.paid} tone="in" />
        <KpiCard label="Unpaid" value={d.unpaid} warn={d.unpaid > 0} hint={`${d.rows.filter((r) => r.status === "Awaiting confirmation").length} month(s) awaiting confirmation`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Monthly ledger" className="lg:col-span-2" bodyClass="">
          {d.rows.length === 0 ? <EmptyState title="No fee entries for this year" /> : (
            <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Month</th><th>Quarter</th><th className="text-right">Fee amount</th><th>Status</th><th>Payment date</th><th>Notes</th><th></th></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{MONTH_NAMES[r.month - 1]} <SourceBadge source={r.source} /></td><td>Q{r.quarter}</td>
                  <td className="num"><Money value={r.feeAmount} /></td><td><Badge color={statusColor(r.status)}>{r.status}</Badge></td>
                  <td>{formatDate(r.paymentDate)}</td><td className="text-xs text-slate-500">{r.notes}</td>
                  <td className="whitespace-nowrap">{editable && <><Link className="btn-ghost btn-sm" href={`/accounting-fees/${r.id}`} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Link><DeleteButton action={deleteFeeAction} id={r.id} label="" confirmText="Delete?" /></>}</td>
                </tr>))}
              </tbody>
            </table></div>
          )}
        </Card>
        <Card title="Quarterly summary" bodyClass="">
          <table className="tbl"><thead><tr><th>Quarter</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Months paid / open</th></tr></thead>
            <tbody>{d.quarters.map((q) => <tr key={q.quarter}><td>Q{q.quarter}</td><td className="num"><Money value={q.total} /></td><td className="num"><Money value={q.paid} /></td><td className="num">{q.monthsPaid} / {q.monthsOutstanding}</td></tr>)}
              <tr className="bg-slate-50 font-semibold"><td>Total year</td><td className="num"><Money value={d.total} /></td><td className="num"><Money value={d.paid} /></td><td></td></tr></tbody></table>
        </Card>
      </div>
      {editable && (
        <details className="card mt-4 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add month</summary>
          <div className="mt-4"><SimpleForm action={saveFeeAction} fields={feeFields} initial={{ year: String(year), month: String(Number(todayISO().slice(5, 7))) }} submitLabel="Add" /></div>
        </details>
      )}
    </>
  );
}
