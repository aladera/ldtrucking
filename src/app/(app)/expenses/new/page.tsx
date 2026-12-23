import { requirePage } from "@/lib/server/auth";
import { listCategories } from "@/lib/server/queries/expenses";
import { getSettings } from "@/lib/server/settings";
import { readingsForForm } from "@/lib/server/queries/vehicles";
import { todayISO } from "@/lib/dates";
import { Card, PageHeader, Alert } from "@/components/ui";
import { ExpenseForm } from "../ExpenseForm";

export const metadata = { title: "New expense" };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requirePage("expenses:add");
  const [cats, s, q, readings] = await Promise.all([listCategories(), getSettings(), searchParams, readingsForForm()]);
  return (
    <>
      <PageHeader title="Record an expense" subtitle="Enter it once — the dashboard, summaries and reports update automatically." />
      {q.saved && <div className="mb-4"><Alert level="success">Expense saved. Enter the next one below.</Alert></div>}
      <Card>
        <ExpenseForm categories={cats} paymentMethods={s.paymentMethods} readings={readings}
          initial={{ date: todayISO(), description: "", vehicle: "", categoryId: "", originalCategory: "", amount: "", odometer: "", liters: "", paymentMethod: "", referenceNo: "", remarks: "" }} />
      </Card>
    </>
  );
}
