import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { auditTrail } from "@/lib/server/queries/audit";
import { Card, PageHeader, Alert } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveOdometerAction } from "../../vat/actions";
import { odometerFields } from "../../vat/fields";

export default async function EditOdometer({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("finance:write");
  const { id } = await params;
  const [r] = await db.select().from(schema.odometerReadings).where(eq(schema.odometerReadings.id, id));
  if (!r) notFound();
  const fromExpense = r.importRef?.startsWith("exp:");
  return (
    <>
      <PageHeader title={`Edit ${r.vehicle} odometer reading`} />
      {fromExpense && <div className="mb-4"><Alert level="info">This reading comes from a fuel expense. Changing the odometer on that expense later will overwrite it.</Alert></div>}
      <div className="space-y-6">
        <Card><SimpleForm action={saveOdometerAction} hidden={{ id }} fields={odometerFields} cancelHref="/odometer" submitLabel="Save changes"
          initial={{ ...r, reading: r.reading?.toString() ?? "" } as never} /></Card>
        <Card title="History"><AuditTrail rows={await auditTrail("odometer", id)} /></Card>
      </div>
    </>
  );
}
