import { requirePage } from "@/lib/server/auth";
import { listBankAccounts } from "@/lib/server/queries/cashin";
import { getSettings } from "@/lib/server/settings";
import { Card, PageHeader } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveCashInAction } from "../actions";
import { cashInFields } from "../fields";

export const metadata = { title: "Record collection" };

export default async function NewCashIn() {
  await requirePage("finance:write");
  const [accts, s] = await Promise.all([listBankAccounts(), getSettings()]);
  return (
    <>
      <PageHeader title="Record cash in / collection" subtitle="A collection does not change the bank balance until its deposit is recorded." />
      <Card>
        <SimpleForm action={saveCashInAction} fields={cashInFields(accts, s.paymentMethods)} attachments="Supporting document"
          initial={{ category: "CUSTOMER_BILLING", client: s.defaultClient, paymentMethod: "Check" }} submitLabel="Save collection" cancelHref="/cash-in" />
      </Card>
    </>
  );
}
