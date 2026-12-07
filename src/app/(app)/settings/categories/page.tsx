import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { listCategories } from "@/lib/server/queries/expenses";
import { Card, Badge, Alert } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveCategoryAction } from "../actions";

const fields = [
  { name: "name", label: "Category name", required: true, max: 80 },
  { name: "sortOrder", label: "Display order", type: "number" as const },
  { name: "active", label: "Active (available for new expenses)", type: "checkbox" as const },
];

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requirePage("admin");
  const { saved } = await searchParams;
  const cats = await listCategories();
  const counts = await db.execute<{ category_id: string; n: number }>(sql`select category_id, count(*)::int as n from expenses group by 1`);
  const n = new Map(counts.rows.map((r) => [r.category_id, Number(r.n)]));
  return (
    <div className="space-y-6">
      {saved && <Alert level="success">Category saved.</Alert>}
      <Card title="Expense categories" bodyClass="">
        <p className="px-4 pt-3 text-xs text-slate-500">Categories in use cannot be deleted — deactivate them instead. Past expenses keep their category.</p>
        <div className="divide-y divide-slate-100">
          {cats.map((c) => (
            <details key={c.id} className="px-4 py-3">
              <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm">
                <span className="font-medium">{c.name} {!c.active && <Badge>Inactive</Badge>}</span>
                <span className="text-xs text-slate-500">{n.get(c.id) ?? 0} expense(s) · order {c.sortOrder}</span>
              </summary>
              <div className="mt-3"><SimpleForm action={saveCategoryAction} hidden={{ id: c.id }} fields={fields} compact submitLabel="Save" initial={{ name: c.name, sortOrder: String(c.sortOrder), active: c.active }} /></div>
            </details>
          ))}
        </div>
      </Card>
      <Card title="Add category"><SimpleForm action={saveCategoryAction} fields={fields} initial={{ active: true, sortOrder: "200" }} submitLabel="Add category" /></Card>
    </div>
  );
}
