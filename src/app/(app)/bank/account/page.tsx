import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { centsInput, toCents } from "@/lib/money";
import { todayISO } from "@/lib/dates";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveBankAccountAction } from "../actions";

export const metadata = { title: "Bank account" };

export default async function BankAccountPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requirePage("finance:write");
  const { id } = await searchParams;
  const [a] = id ? await db.select().from(schema.bankAccounts).where(eq(schema.bankAccounts.id, id)) : [];
  return (
    <>
      <PageHeader title={a ? "Bank account & beginning balance" : "Add bank account"} subtitle="The beginning balance is the starting point of the running balance. Changing it recalculates every balance." />
      <Card>
        <SimpleForm action={saveBankAccountAction} hidden={a ? { id: a.id } : {}} cancelHref="/bank" columns={2}
          initial={a ? { ...a, openingBalance: centsInput(toCents(a.openingBalance)) } as never : { openingDate: todayISO() }}
          fields={[
            { name: "name", label: "Account name", required: true, max: 120 },
            { name: "bankName", label: "Bank", max: 120 },
            { name: "accountNoLast4", label: "Account no. (last 4 digits only)", max: 4 },
            { name: "openingBalance", label: "Beginning bank balance", type: "money", required: true },
            { name: "openingDate", label: "Beginning balance date", type: "date", required: true, hint: "Transactions on or after this date build on this balance" },
          ]} />
      </Card>
    </>
  );
}
