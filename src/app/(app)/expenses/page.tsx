import Link from "next/link";
import { Plus, Paperclip, AlertTriangle, Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { listExpenses, listCategories } from "@/lib/server/queries/expenses";
import { kmPerLiterByExpense } from "@/lib/server/queries/vehicles";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { formatDate } from "@/lib/dates";
import { Card, PageHeader, Money, SortHeader, Pagination, EmptyState, Alert, Badge, SourceBadge, withParams } from "@/components/ui";
import { peso } from "@/lib/money";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const f = {
    q: sp(params, "q"), vehicle: sp(params, "vehicle"), categoryId: sp(params, "categoryId"), from: sp(params, "from"), to: sp(params, "to"),
    min: sp(params, "min"), max: sp(params, "max"), sort: sp(params, "sort"), dir: sp(params, "dir"), page: sp(params, "page"), unusual: sp(params, "unusual"), fuelNoOdo: sp(params, "fuelNoOdo"),
  };
  const [data, cats, kml] = await Promise.all([listExpenses(f), listCategories(), kmPerLiterByExpense()]);
  const fuelId = cats.find((c) => c.name === "Fuel")?.id;
  const saved = sp(params, "saved");
  const filtered = Object.entries(f).some(([k, v]) => v && !["sort", "dir", "page"].includes(k));
  const exportQs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !["page", "sort", "dir"].includes(k)) as [string, string][]).toString();

  return (
    <>
      <PageHeader title="Expenses" subtitle="Every company expense, by vehicle and category."
        actions={<>
          <Link className="btn-secondary" href={`/reports/expenses?${exportQs}`}><Download className="h-4 w-4" />Report / export</Link>
          {can(user.role, "expenses:add") && <Link className="btn-primary" href="/expenses/new"><Plus className="h-4 w-4" />Add expense</Link>}
        </>} />
      {saved && <div className="mb-4"><Alert level="success">{saved === "deleted" ? "Expense deleted." : saved === "updated" ? "Expense updated." : "Expense saved."}</Alert></div>}

      <form className="card no-print mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" method="get">
        <input name="q" defaultValue={f.q} placeholder="Search description, ref, remarks…" className="input lg:col-span-2" aria-label="Search" />
        <select name="vehicle" defaultValue={f.vehicle ?? ""} className="input" aria-label="Vehicle">
          <option value="">All vehicles</option>
          {Object.entries(VEHICLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select name="categoryId" defaultValue={f.categoryId ?? ""} className="input" aria-label="Category">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="date" name="from" defaultValue={f.from} className="input" aria-label="From date" />
        <input type="date" name="to" defaultValue={f.to} className="input" aria-label="To date" />
        <input name="min" defaultValue={f.min} placeholder="Min ₱" inputMode="decimal" className="input" aria-label="Minimum amount" />
        <input name="max" defaultValue={f.max} placeholder="Max ₱" inputMode="decimal" className="input" aria-label="Maximum amount" />
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="unusual" value="1" defaultChecked={f.unusual === "1"} className="h-4 w-4 rounded" />Unusually high only</label>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="fuelNoOdo" value="1" defaultChecked={f.fuelNoOdo === "1"} className="h-4 w-4 rounded" />Fuel without odometer only</label>
        <div className="flex gap-2 lg:col-span-2 lg:justify-end">
          <button className="btn-primary">Apply filters</button>
          {filtered && <Link href="/expenses" className="btn-ghost">Clear</Link>}
        </div>
      </form>

      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
        <span>Total of {data.total.toLocaleString()} matching expenses: <strong className="text-out">{peso(data.totalAmount)}</strong></span>
        <span className="flex items-center gap-1 text-xs text-slate-500"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" />= unusually high for its category</span>
      </div>

      <Card bodyClass="">
        {data.rows.length === 0 ? (
          <EmptyState title="No expenses found">{filtered ? "Try clearing the filters." : "Add an expense or import the Excel workbook in Settings."}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr>
                <SortHeader label="Date" field="date" base="/expenses" params={params} />
                <SortHeader label="Description" field="description" base="/expenses" params={params} defaultDir="asc" />
                <SortHeader label="Vehicle" field="vehicle" base="/expenses" params={params} defaultDir="asc" />
                <SortHeader label="Category" field="category" base="/expenses" params={params} defaultDir="asc" />
                <th className="text-right">Odometer</th>
                <th className="hidden text-right md:table-cell">Liters</th>
                <th className="hidden text-right md:table-cell">km/L</th>
                <SortHeader label="Amount" field="amount" base="/expenses" params={params} className="text-right" />
                <th className="hidden md:table-cell">Ref / Payment</th>
                <th></th>
              </tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                    <td>
                      <Link href={`/expenses/${r.id}`} className="font-medium text-slate-800 hover:text-brand-700 hover:underline">{r.description}</Link>
                      {r.originalCategory && <div className="text-xs text-slate-500">{r.originalCategory}</div>}
                    </td>
                    <td className="whitespace-nowrap">{r.vehicle === "SHARED" ? <Badge>Shared</Badge> : <Badge color="blue">{r.vehicle}</Badge>}</td>
                    <td className="whitespace-nowrap">{r.categoryName}</td>
                    <td className="num">{r.odometer !== null ? r.odometer.toLocaleString()
                      : r.categoryId === fuelId && r.vehicle !== "SHARED" && r.source !== "IMPORT" ? <Link href={`/expenses/${r.id}`} className="text-xs font-semibold text-amber-700 hover:underline" title="Fuel expense saved without an odometer reading">Missing</Link> : "—"}</td>
                    <td className="num hidden md:table-cell">{r.liters !== null ? r.liters.toFixed(1) : "—"}</td>
                    <td className="num hidden md:table-cell">{kml.has(r.id) ? kml.get(r.id)!.toFixed(2) : "—"}</td>
                    <td className="num">
                      <span className="inline-flex items-center gap-1">
                        {r.unusual && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-label="Unusually high" />}
                        <Money value={r.amount} tone="out" />
                      </span>
                    </td>
                    <td className="hidden text-xs text-slate-500 md:table-cell">{[r.referenceNo, r.paymentMethod].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex items-center gap-2">
                        {r.attachments > 0 && <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-label={`${r.attachments} attachment(s)`} />}
                        <SourceBadge source={r.source} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={data.page} pages={data.pages} total={data.total} base="/expenses" params={params} />
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        Summaries: <Link className="text-brand-700 hover:underline" href="/monthly-summary">monthly &amp; annual</Link> ·{" "}
        <Link className="text-brand-700 hover:underline" href="/vehicle-summary">per vehicle</Link> ·{" "}
        <Link className="text-brand-700 hover:underline" href={withParams("/settings/audit", {}, { entity: "expense" })}>change history</Link>
      </p>
    </>
  );
}
