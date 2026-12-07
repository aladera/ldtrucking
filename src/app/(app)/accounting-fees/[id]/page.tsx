import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { centsInput, toCentsOrNull } from "@/lib/money";
import { MONTH_NAMES } from "@/lib/dates";
import { auditTrail } from "@/lib/server/queries/audit";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveFeeAction } from "../../vat/actions";
import { feeFields } from "../../vat/fields";

export default async function EditFee({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("finance:write");
  const { id } = await params;
  const [r] = await db.select().from(schema.accountingFees).where(eq(schema.accountingFees.id, id));
  if (!r) notFound();
  return (
    <>
      <PageHeader title={`Edit fee — ${MONTH_NAMES[r.month - 1]} ${r.year}`} />
      <div className="space-y-6">
        <Card><SimpleForm action={saveFeeAction} hidden={{ id }} fields={feeFields} cancelHref={`/accounting-fees?year=${r.year}`} submitLabel="Save changes"
          initial={{ ...r, year: String(r.year), month: String(r.month), feeAmount: centsInput(toCentsOrNull(r.feeAmount)) } as never} /></Card>
        <Card title="History"><AuditTrail rows={await auditTrail("accounting_fee", id)} /></Card>
      </div>
    </>
  );
}
