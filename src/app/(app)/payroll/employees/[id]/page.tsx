import Link from "next/link";
import { notFound } from "next/navigation";
import { getEmployee, loansWithBalance, finalizedItems, LOAN_LABELS } from "@/lib/server/payroll";
import { auditTrail } from "@/lib/server/queries/audit";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { toCents, toCentsOrNull, peso } from "@/lib/money";
import { formatDate, todayISO } from "@/lib/dates";
import { Card, Alert, Badge, Money } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { AuditTrail } from "@/components/AuditTrail";
import { saveLoanAction, deleteLoanAction } from "../../actions";
import { loanFields } from "../../fields";
import { missingGovIds } from "@/lib/employees";

export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const q = await searchParams;
  const e = await getEmployee(id);
  if (!e) notFound();
  const year = todayISO().slice(0, 4);
  const [loans, pay, trail] = await Promise.all([loansWithBalance(id), finalizedItems(`${year}-01-01`, `${year}-12-31`), auditTrail("employee", id)]);
  const mine = pay.filter((p) => p.employeeId === id).reverse();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{e.name}</h2>
          <p className="text-sm text-slate-500">{e.position} · {e.vehicle === "SHARED" ? "Shared / company-wide" : e.vehicle}{!e.active && <> · <Badge>Inactive</Badge></>}</p>
        </div>
        <div className="flex gap-2"><Link href={`/employees/${id}`} className="btn-secondary">Employee record</Link><Link href="/payroll/employees" className="btn-ghost">All pay rates</Link></div>
      </div>
            {missingGovIds(e).length > 0 && <Alert level="warning">Missing {missingGovIds(e).join(", ")} — add them in the <Link href={`/employees/${id}`} className="font-medium underline">employee record</Link> before filing remittances.</Alert>}
      {sp(q, "saved") === "loan" && <Alert level="success">Loan / cash advance saved. It will be deducted from the next pay run.</Alert>}
      <Card title="Pay rates" actions={<Link href={`/employees/${id}#edit`} className="text-sm text-brand-700 hover:underline">Edit in employee record</Link>}>
        {(() => {
          const daily = toCents(e.dailyRate), trip = toCents(e.tripRate), ot = toCentsOrNull(e.otHourlyRate);
          if (!daily && !trip) return <p className="text-sm text-amber-700">No pay rate yet — not included in pay runs. <Link href={`/employees/${id}#edit`} className="font-medium underline">Set it in the employee record</Link>.</p>;
          return (
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div><dt className="text-xs font-medium text-slate-500">Daily rate</dt><dd className="mt-0.5 font-semibold">{daily ? peso(daily) : "—"}</dd></div>
              <div><dt className="text-xs font-medium text-slate-500">Per trip</dt><dd className="mt-0.5 font-semibold">{trip ? peso(trip) : "—"}</dd></div>
              <div><dt className="text-xs font-medium text-slate-500">OT per hour</dt><dd className="mt-0.5 font-semibold">{ot ? peso(ot) : <span className="font-normal text-slate-500">auto (daily ÷ 8 × 125%)</span>}</dd></div>
              <div><dt className="text-xs font-medium text-slate-500">Withholding tax</dt><dd className="mt-0.5">{e.isMinimumWageEarner ? <Badge color="gray">Minimum wage — exempt</Badge> : "Regular"}</dd></div>
            </dl>
          );
        })()}
      </Card>
      <Card title="Loans & cash advances" bodyClass="">
        {loans.length === 0 ? <p className="p-4 text-sm text-slate-500">None.</p> : (
          <div className="table-wrap"><table className="tbl text-sm">
            <thead><tr><th>Type</th><th>Description</th><th>From</th><th className="text-right">Amount</th><th className="text-right">Per run</th><th className="text-right">Deducted</th><th className="text-right">Balance</th><th></th></tr></thead>
            <tbody>{loans.map((l) => (
              <tr key={l.id}><td>{LOAN_LABELS[l.type]} {!l.active && <Badge>Inactive</Badge>}</td><td>{l.description}</td><td>{formatDate(l.startDate)}</td>
                <td className="num"><Money value={l.principalC} /></td><td className="num"><Money value={l.perRunC} /></td><td className="num"><Money value={l.paid} /></td>
                <td className="num font-semibold">{l.balance === 0 ? <Badge color="green">Paid</Badge> : peso(l.balance)}{l.pending > 0 && <div className="text-[11px] font-normal text-slate-500">{peso(l.pending)} in draft run</div>}</td>
                <td>{l.paid === 0 && <DeleteButton action={deleteLoanAction} id={l.id} label="" confirmText="Delete?" />}</td></tr>))}
            </tbody>
          </table></div>
        )}
        <details className="border-t border-slate-100 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add loan or cash advance</summary>
          <div className="mt-3"><SimpleForm action={saveLoanAction} hidden={{ employeeId: id }} fields={loanFields} initial={{ type: "CASH_ADVANCE", startDate: todayISO(), active: true }} submitLabel="Add" /></div>
        </details>
      </Card>
      <Card title={`Pay history ${year}`} bodyClass="">
        {mine.length === 0 ? <p className="p-4 text-sm text-slate-500">No finalized pay this year.</p> : (
          <div className="table-wrap"><table className="tbl text-sm">
            <thead><tr><th>Pay date</th><th className="text-right">Days</th><th className="text-right">Trips</th><th className="text-right">OT hrs</th><th className="text-right">Gross</th><th className="text-right">Contrib.</th><th className="text-right">Tax</th><th className="text-right">Net</th><th></th></tr></thead>
            <tbody>{mine.map((p) => (
              <tr key={p.runId}><td>{formatDate(p.payDate)}</td><td className="num">{p.daysWorked}</td><td className="num">{p.trips}</td><td className="num">{p.otHours}</td>
                <td className="num"><Money value={p.gross} /></td><td className="num"><Money value={p.sssEe + p.phicEe + p.hdmfEe} /></td><td className="num"><Money value={p.withholdingTax} /></td><td className="num font-semibold"><Money value={p.netPay} /></td>
                <td><a className="text-xs text-brand-700 hover:underline" href={`/api/payroll/${p.runId}/payslips?employee=${id}`}>Payslip</a></td></tr>))}
            </tbody>
          </table></div>
        )}
      </Card>
      <Card title="History"><AuditTrail rows={trail} /></Card>
    </div>
  );
}
