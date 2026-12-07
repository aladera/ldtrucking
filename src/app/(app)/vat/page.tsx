import Link from "next/link";
import { Pencil, Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { vatData } from "@/lib/server/queries/ledgers";
import { getSettings } from "@/lib/server/settings";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, todayISO, quarterOf } from "@/lib/dates";
import { vatDueDate } from "@/lib/finance";
import { Card, PageHeader, Money, Badge, statusColor, Alert, KpiCard, EmptyState, SourceBadge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { saveVatAction, deleteVatAction } from "./actions";
import { vatFields } from "./fields";
import clsx from "clsx";

export const metadata = { title: "VAT Tracker" };

export default async function VatPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const [d, s] = await Promise.all([vatData(), getSettings()]);
  const today = todayISO();
  const y = Number(today.slice(0, 4)), q = quarterOf(today);
  return (
    <>
      <PageHeader title="VAT Payment Tracker" subtitle="Quarterly VAT payable vs. remitted (BIR 2550Q)" actions={<Link className="btn-secondary" href="/reports/vat"><Download className="h-4 w-4" />VAT report</Link>} />
      {sp(params, "saved") && <div className="mb-4"><Alert level="success">VAT record saved.</Alert></div>}
      <div className="mb-4 space-y-2">
        {d.rows.filter((r) => r.alert).map((r) => (
          <Alert key={r.id} level={r.alert === "overdue" ? "danger" : "warning"}>
            Q{r.quarter} {r.year}: {r.alert === "overdue" ? "past its due date" : `due ${formatDate(r.dueDate)}`} — {r.status}{r.status === "Pending Filing" ? " (actual payable not yet confirmed)" : ""}.
          </Alert>
        ))}
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <KpiCard label="Total VAT payable" value={d.totals.payable} tone="out" />
        <KpiCard label="Total remitted" value={d.totals.remitted} tone="in" />
        <KpiCard label="Variance outstanding" value={d.totals.variance} warn={d.totals.variance !== 0} hint="Payable − remitted" />
      </div>
      <Card bodyClass="">
        {d.rows.length === 0 ? <EmptyState title="No VAT quarters yet" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Quarter</th><th>Due date</th><th className="text-right">Actual payable</th><th className="text-right">Remitted</th><th>Payment date</th><th className="text-right">Running total remitted</th><th className="text-right">Variance</th><th>Status</th><th>Notes / anomalies</th><th></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} className={clsx(r.alert === "overdue" && "bg-red-50/60", r.alert === "due-soon" && "bg-amber-50/60")}>
                <td className="font-medium">Q{r.quarter} {r.year} <SourceBadge source={r.source} /></td>
                <td className="whitespace-nowrap">{formatDate(r.dueDate)}</td>
                <td className="num"><Money value={r.payable} /></td>
                <td className="num"><Money value={r.remitted} tone="in" /></td>
                <td className="whitespace-nowrap">{formatDate(r.paymentDate)}</td>
                <td className="num"><Money value={r.runningRemitted} /></td>
                <td className={clsx("num", r.variance && "font-semibold text-out")}><Money value={r.variance} /></td>
                <td><Badge color={statusColor(r.status)}>{r.status}</Badge></td>
                <td className="max-w-xs text-xs text-slate-500">{r.notes}</td>
                <td className="whitespace-nowrap">{editable && <><Link className="btn-ghost btn-sm" href={`/vat/${r.id}`} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Link><DeleteButton action={deleteVatAction} id={r.id} label="" confirmText="Delete?" /></>}</td>
              </tr>))}
              <tr className="bg-slate-50 font-semibold"><td colSpan={2}>Total</td><td className="num"><Money value={d.totals.payable} /></td><td className="num"><Money value={d.totals.remitted} /></td><td colSpan={2}></td><td className="num"><Money value={d.totals.variance} /></td><td colSpan={3}></td></tr>
            </tbody>
          </table></div>
        )}
      </Card>
      {editable && (
        <details className="card mt-4 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add VAT quarter</summary>
          <div className="mt-4"><SimpleForm action={saveVatAction} fields={vatFields} initial={{ year: String(y), quarter: String(q), dueDate: vatDueDate(y, q) }} submitLabel="Add quarter" /></div>
        </details>
      )}
      <p className="mt-3 text-xs text-slate-500">Status: Pending Filing (no payable yet) → Awaiting Payment → Paid - Reconciled, or Paid - Variance when the amount remitted differs. Reminders start {s.vatReminderDays} days before each due date.</p>
    </>
  );
}
