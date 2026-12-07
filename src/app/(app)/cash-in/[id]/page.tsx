import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getCashIn, listBankAccounts } from "@/lib/server/queries/cashin";
import { attachmentsFor } from "@/lib/server/queries/expenses";
import { auditTrail } from "@/lib/server/queries/audit";
import { getSettings } from "@/lib/server/settings";
import { formatDate, todayISO } from "@/lib/dates";
import { centsInput, peso } from "@/lib/money";
import { Card, PageHeader, Badge, statusColor, Alert, SourceBadge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { AttachmentList } from "@/components/Attachments";
import { AuditTrail } from "@/components/AuditTrail";
import { saveCashInAction, deleteCashInAction, recordDepositAction, deleteCashInAttachmentAction } from "../actions";
import { cashInFields } from "../fields";

export const metadata = { title: "Collection" };

export default async function CashInDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requirePage();
  const { id } = await params;
  const { saved } = await searchParams;
  const r = await getCashIn(id);
  if (!r) notFound();
  const [accts, s, files, trail] = await Promise.all([listBankAccounts(), getSettings(), attachmentsFor("cash_in", id), auditTrail("cash_in", id)]);
  const editable = can(user.role, "finance:write");
  return (
    <>
      <PageHeader title={r.billingPeriod ? `Billing ${r.billingPeriod}` : "Collection"}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2">{r.client} {r.excluded ? <Badge>Excluded</Badge> : <Badge color={statusColor(r.status)}>{r.status}</Badge>} <SourceBadge source={r.source} /></span>}
        actions={editable && <DeleteButton action={deleteCashInAction} id={id} small={false} confirmText="Delete this collection?" />} />
      {saved === "deposit" && <div className="mb-4"><Alert level="success">Deposit recorded — the bank balance now includes it.</Alert></div>}
      <div className="space-y-6">
        <Card title="Bank deposit">
          {r.depositId ? (
            <p className="text-sm">Deposited <strong>{peso(r.depositAmount)}</strong> on <strong>{formatDate(r.depositDate)}</strong>. <Link className="text-brand-700 hover:underline" href={`/bank?highlight=${r.depositId}`}>View in Bank Cash Flow</Link>
              {r.depositAmount !== null && r.depositAmount !== r.netAmount && <span className="block text-xs text-slate-500">Deposit differs from the ₱{(r.netAmount / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} check — amounts were taken out before deposit.</span>}</p>
          ) : r.beforeLedger ? <p className="text-sm text-slate-500">Received before the bank ledger&apos;s beginning balance date, so its deposit is already part of the beginning balance.</p>
            : r.excluded ? <p className="text-sm text-slate-500">Excluded collections cannot be deposited until the flag is cleared.</p>
            : r.netAmount <= 0 ? <p className="text-sm text-slate-500">Nothing collected yet. Record the amount received above first.</p>
            : editable && accts.length ? (
              <>
                <p className="mb-3 text-sm text-slate-600">Collected but <strong>not yet in the bank balance</strong>. Record the deposit when the bank credits it — it can only be recorded once.</p>
                <SimpleForm action={recordDepositAction} hidden={{ cashInId: id }} columns={4} compact submitLabel="Record deposit"
                  initial={{ bankAccountId: accts[0].id, date: r.date ?? todayISO(), amount: centsInput(r.netAmount), referenceNo: r.referenceNo ?? "" }}
                  fields={[
                    { name: "bankAccountId", label: "Bank account", type: "select", required: true, options: accts.map((a) => ({ value: a.id, label: a.name })) },
                    { name: "date", label: "Deposit / bank credit date", type: "date", required: true },
                    { name: "amount", label: "Amount credited", type: "money", hint: "If less than the check, the rest was taken out first" },
                    { name: "referenceNo", label: "Deposit reference" },
                  ]} />
              </>
            ) : <p className="text-sm text-slate-500">Not yet deposited.{!accts.length && " Set up a bank account in Bank Cash Flow first."}</p>}
        </Card>
        {editable && (
          <Card title="Details">
            <SimpleForm action={saveCashInAction} hidden={{ id }} fields={cashInFields(accts, s.paymentMethods)} attachments="Supporting document" cancelHref="/cash-in" submitLabel="Save changes"
              initial={{ ...r, billedAmount: centsInput(r.billedAmount), grossAmount: centsInput(r.grossAmount || null), taxAmount: centsInput(r.taxAmount || null), netAmount: centsInput(r.netAmount || null) } as never} />
          </Card>
        )}
        <Card title="Supporting documents"><AttachmentList items={files} canEdit={editable} deleteAction={deleteCashInAttachmentAction} /></Card>
        <Card title="History"><AuditTrail rows={trail} /></Card>
      </div>
    </>
  );
}
