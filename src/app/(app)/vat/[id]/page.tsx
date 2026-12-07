import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { centsInput, toCentsOrNull } from "@/lib/money";
import { auditTrail } from "@/lib/server/queries/audit";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveVatAction } from "../actions";
import { vatFields } from "../fields";

export default async function EditVat({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("finance:write");
  const { id } = await params;
  const [r] = await db.select().from(schema.vatPayments).where(eq(schema.vatPayments.id, id));
  if (!r) notFound();
  return (
    <>
      <PageHeader title={`Edit VAT Q${r.quarter} ${r.year}`} />
      <div className="space-y-6">
        <Card><SimpleForm action={saveVatAction} hidden={{ id }} fields={vatFields} cancelHref="/vat" submitLabel="Save changes"
          initial={{ ...r, year: String(r.year), quarter: String(r.quarter), payable: centsInput(toCentsOrNull(r.payable)), remitted: centsInput(toCentsOrNull(r.remitted)) } as never} /></Card>
        <Card title="History"><AuditTrail rows={await auditTrail("vat", id)} /></Card>
      </div>
    </>
  );
}
