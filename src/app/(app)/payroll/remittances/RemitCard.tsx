import { ExternalLink, Download, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { centsInput, toCents } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { safePortalUrl } from "@/lib/remittance";
import type { remittanceBoard } from "@/lib/server/remittance";
import { Money, Badge } from "@/components/ui";
import { CopyButton, DeleteButton } from "@/components/client";
import { SimpleForm } from "@/components/SimpleForm";
import { AttachmentList } from "@/components/Attachments";
import { markRemittancePaidAction, undoRemittancePaidAction, deleteRemittanceDocAction } from "../actions";

type Card = Awaited<ReturnType<typeof remittanceBoard>>[number];
type Doc = Parameters<typeof AttachmentList>[0]["items"][number];

const STATE = {
  paid: { color: "green", text: "Paid" },
  overdue: { color: "red", text: "Overdue" },
  "due-soon": { color: "amber", text: "Due soon" },
  open: { color: "gray", text: "Not paid yet" },
  nothing: { color: "gray", text: "Nothing to remit" },
} as const;

export function RemitCard({ c, month, docs }: { c: Card; month: string; docs: Doc[] }) {
  const portal = safePortalUrl(c.setup.portalUrl);
  const st = STATE[c.state];
  const peso = (cents: number) => centsInput(cents) ?? "0.00";
  return (
    <section id={c.key} className={"card scroll-mt-20 p-4 " + (c.state === "overdue" ? "ring-1 ring-red-300" : c.state === "due-soon" ? "ring-1 ring-amber-300" : "")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{c.label}</h3>
          <p className="text-xs text-slate-500">{c.employees} employee(s){c.due && <> · due {formatDate(c.due)}</>}</p>
        </div>
        <Badge color={st.color}>{c.state === "paid" ? <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> : c.state === "overdue" ? <AlertTriangle className="mr-1 inline h-3.5 w-3.5" /> : c.state === "due-soon" ? <Clock className="mr-1 inline h-3.5 w-3.5" /> : null}{st.text}</Badge>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500">Total to remit</p>
          <p className="text-2xl font-semibold text-slate-900"><Money value={c.total} /></p>
          <p className="text-xs text-slate-500">Employee <Money value={c.ee} /> + employer <Money value={c.er} /></p>
        </div>
        {c.total > 0 && <CopyButton value={peso(c.total)} label="Copy" />}
      </div>

      <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500">{c.employerNoLabel}</dt>
          <dd className="flex items-center gap-1">{c.setup.employerNo ? <><span className="font-mono text-slate-800">{c.setup.employerNo}</span><CopyButton value={c.setup.employerNo} label="" /></> : <a href="#setup" className="text-amber-700 underline">Set it up</a>}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500">Period</dt>
          <dd className="flex items-center gap-1"><span className="font-mono text-slate-800">{month}</span><CopyButton value={month} label="" /></dd>
        </div>
        {!c.due && c.state !== "paid" && c.total > 0 && <p className="text-slate-500">No due date set — <a href="#setup" className="underline">add the due day</a> to get reminders.</p>}
        {c.missingNumbers.length > 0 && <p className="flex gap-1 text-amber-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />No {c.label} no. for {c.missingNumbers.join(", ")}</p>}
      </dl>

      {c.total > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {portal && <a href={portal} target="_blank" rel="noopener noreferrer" className={c.payment ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>Pay on {c.portalName}<ExternalLink className="h-3.5 w-3.5" /></a>}
          <a href={`/api/payroll/remittance-list?agency=${c.key}&month=${month}`} className="btn-secondary btn-sm"><Download className="h-3.5 w-3.5" />Employee list</a>
        </div>
      )}

      {c.payment ? (
        <div className="mt-3 rounded-lg bg-green-50 p-3 text-xs text-green-900">
          <p><strong>Paid <Money value={toCents(c.payment.amount)} /></strong> on {formatDate(c.payment.paidOn)}{c.payment.referenceNo && <> · {c.refLabel} <span className="font-mono">{c.payment.referenceNo}</span></>}</p>
          {c.payment.notes && <p className="mt-1">{c.payment.notes}</p>}
          {toCents(c.payment.amount) !== c.total && c.total > 0 && <p className="mt-1 text-amber-800">Recorded amount differs from the computed total — check if this month&apos;s pay runs changed.</p>}
          {docs.length > 0 && <div className="mt-2"><AttachmentList items={docs} canEdit deleteAction={deleteRemittanceDocAction} /></div>}
          <div className="mt-2 flex flex-wrap gap-2">
            <details className="w-full">
              <summary className="cursor-pointer text-green-800 underline">Edit payment / add receipt</summary>
              <div className="mt-2 rounded bg-white p-3 text-slate-800">
                <PayForm c={c} month={month} />
              </div>
            </details>
            <DeleteButton action={undoRemittancePaidAction} id={c.payment.id} label="Undo “paid”" confirmText="Remove this payment record?" />
          </div>
        </div>
      ) : c.total > 0 && (
        <details className="mt-3 rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">✓ Mark as paid</summary>
          <div className="mt-3"><PayForm c={c} month={month} /></div>
        </details>
      )}
    </section>
  );
}

function PayForm({ c, month }: { c: Card; month: string }) {
  const p = c.payment;
  return (
    <SimpleForm action={markRemittancePaidAction} hidden={{ agency: c.key, month }} columns={2} compact submitLabel="Save payment"
      attachments="Receipt / proof of payment"
      initial={{ amount: centsInput(p ? toCents(p.amount) : c.total), paidOn: p?.paidOn ?? "", referenceNo: p?.referenceNo ?? "", notes: p?.notes ?? "" }}
      fields={[
        { name: "amount", label: "Amount paid", type: "money", required: true },
        { name: "paidOn", label: "Date paid", type: "date", required: true },
        { name: "referenceNo", label: c.refLabel, max: 60, span: 2 },
        { name: "notes", label: "Notes", max: 500, span: 2 },
      ]} />
  );
}
