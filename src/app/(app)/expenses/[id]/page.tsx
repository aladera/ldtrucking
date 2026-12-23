import { notFound } from "next/navigation";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getExpense, listCategories, attachmentsFor } from "@/lib/server/queries/expenses";
import { getSettings } from "@/lib/server/settings";
import { readingsForForm } from "@/lib/server/queries/vehicles";
import { auditTrail } from "@/lib/server/queries/audit";
import { amount } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Card, PageHeader, SourceBadge } from "@/components/ui";
import { DeleteButton } from "@/components/client";
import { AttachmentList } from "@/components/Attachments";
import { AuditTrail } from "@/components/AuditTrail";
import { ExpenseForm } from "../ExpenseForm";
import { deleteExpenseAction, deleteAttachmentAction } from "../actions";

export const metadata = { title: "Expense" };

export default async function ExpenseDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage();
  const { id } = await params;
  const e = await getExpense(id);
  if (!e) notFound();
  const [cats, s, files, trail, readings] = await Promise.all([listCategories(), getSettings(), attachmentsFor("expense", id), auditTrail("expense", id), readingsForForm()]);
  const editable = can(user.role, "finance:write");
  return (
    <>
      <PageHeader title={editable ? "Edit expense" : "Expense"} subtitle={<>{e.description} · {formatDate(e.date)} <SourceBadge source={e.source} /></>}
        actions={editable && <DeleteButton action={deleteExpenseAction} id={id} small={false} confirmText="Delete this expense permanently?" />} />
      <div className="space-y-6">
        {editable ? (
          <Card>
            <ExpenseForm categories={cats} paymentMethods={s.paymentMethods} readings={readings} initial={{
              id, date: e.date, description: e.description, vehicle: e.vehicle, categoryId: e.categoryId, originalCategory: e.originalCategory ?? "",
              amount: amount(e.amountCents).replace(/,/g, ""), odometer: e.odometer?.toString() ?? "", liters: e.liters ?? "", paymentMethod: e.paymentMethod ?? "", referenceNo: e.referenceNo ?? "", remarks: e.remarks ?? "",
            }} />
          </Card>
        ) : (
          <Card><dl className="grid gap-3 text-sm sm:grid-cols-3">
            {[["Date", formatDate(e.date)], ["Vehicle", e.vehicle], ["Category", e.categoryName], ["Amount", `₱${amount(e.amountCents)}`], ["Original category", e.originalCategory], ["Odometer", e.odometer], ["Liters", e.liters], ["Payment method", e.paymentMethod], ["Reference", e.referenceNo], ["Remarks", e.remarks]].map(([k, val]) => (
              <div key={String(k)}><dt className="label">{k}</dt><dd>{val ?? "—"}</dd></div>))}
          </dl></Card>
        )}
        <Card title="Receipts & attachments"><AttachmentList items={files} canEdit={editable} deleteAction={deleteAttachmentAction} /></Card>
        <Card title="Transaction history"><AuditTrail rows={trail} /></Card>
      </div>
    </>
  );
}
