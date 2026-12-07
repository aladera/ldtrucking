import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { listBankAccounts } from "@/lib/server/queries/cashin";
import { depositableCollections } from "@/lib/server/queries/bank-helpers";
import { auditTrail } from "@/lib/server/queries/audit";
import { centsInput, toCents, toCentsOrNull } from "@/lib/money";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveBankTxAction } from "../actions";
import { bankTxFields } from "../fields";

export const metadata = { title: "Edit bank transaction" };

export default async function EditBankTx({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("finance:write");
  const { id } = await params;
  const [t] = await db.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.id, id));
  if (!t) notFound();
  const [accts, cols, trail] = await Promise.all([listBankAccounts(), depositableCollections(t.cashInId), auditTrail("bank_tx", id)]);
  return (
    <>
      <PageHeader title="Edit bank transaction" subtitle={t.description} />
      <div className="space-y-6">
        <Card><SimpleForm action={saveBankTxAction} hidden={{ id }} fields={bankTxFields(accts, cols)} cancelHref={`/bank?account=${t.bankAccountId}`} submitLabel="Save changes"
          initial={{ ...t, affectsBalance: t.affectsBalance ? "yes" : "no", cashOut: centsInput(toCents(t.cashOut) || null), cashIn: centsInput(toCents(t.cashIn) || null), checkAmount: centsInput(toCentsOrNull(t.checkAmount)), cashInId: t.cashInId ?? "" } as never} /></Card>
        <Card title="History"><AuditTrail rows={trail} /></Card>
      </div>
    </>
  );
}
