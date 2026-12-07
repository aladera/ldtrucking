import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { auditTrail } from "@/lib/server/queries/audit";
import { centsInput, toCents, toCentsOrNull } from "@/lib/money";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveBudgetEntryAction } from "../actions";
import { budgetFields } from "../fields";

export default async function EditBudget({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("finance:write");
  const { id } = await params;
  const [b] = await db.select().from(schema.budgetEntries).where(eq(schema.budgetEntries.id, id));
  if (!b) notFound();
  const trail = await auditTrail("budget", id);
  return (
    <>
      <PageHeader title="Edit budget entry" />
      <div className="space-y-6">
        <Card><SimpleForm action={saveBudgetEntryAction} hidden={{ id }} fields={budgetFields} cancelHref="/budget" submitLabel="Save changes"
          initial={{ ...b, amount: centsInput(toCents(b.amount)), statedBalance: centsInput(toCentsOrNull(b.statedBalance)) } as never} /></Card>
        <Card title="History"><AuditTrail rows={trail} /></Card>
      </div>
    </>
  );
}
