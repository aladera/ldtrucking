import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSpreadsheet, FileText } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { getReport, filtersFromParams, formatCell } from "@/lib/server/reports";
import { listCategories } from "@/lib/server/queries/expenses";
import { availableYears } from "@/lib/server/queries/summary";
import { getSettings } from "@/lib/server/settings";
import { VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { Card, PageHeader, EmptyState } from "@/components/ui";
import { DateRangeFilter, PrintButton } from "@/components/client";
import clsx from "clsx";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> }) {
  const { slug } = await params;
  const def = getReport(slug);
  if (!def) notFound();
  await requirePage(def.permission ?? "view");
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0] : v]])));
  const f = filtersFromParams(def, qs);
  const [r, cats, years, s] = await Promise.all([def.run(f), listCategories(), availableYears(), getSettings()]);
  const exportQs = (fmt: string) => { const q = new URLSearchParams(qs); q.set("format", fmt); return `/api/reports/${slug}?${q.toString()}`; };
  const has = (k: string) => def.filters.includes(k as never);
  const numeric = (t?: string) => t && t !== "text" && t !== "date";

  return (
    <>
      <PageHeader title={r.title} subtitle={r.subtitle}
        actions={<>
          <a className="btn-secondary" href={exportQs("xlsx")}><FileSpreadsheet className="h-4 w-4" />Excel</a>
          <a className="btn-secondary" href={exportQs("pdf")}><FileText className="h-4 w-4" />PDF</a>
          <PrintButton />
        </>} />
      <div className="no-print mb-4 flex flex-wrap items-end gap-3">
        {has("date") && <DateRangeFilter defaultPreset={def.defaultRange ?? "ytd"} />}
        <form method="get" className="flex flex-wrap items-end gap-2">
          {["range", "from", "to"].map((k) => qs.get(k) && <input key={k} type="hidden" name={k} value={qs.get(k)!} />)}
          {has("vehicle") && <select name="vehicle" defaultValue={f.vehicle ?? ""} className="input w-auto" aria-label="Vehicle"><option value="">All vehicles</option>{Object.entries(VEHICLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
          {has("category") && <select name="categoryId" defaultValue={f.categoryId ?? ""} className="input w-auto" aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
          {has("status") && <select name="status" defaultValue={f.status ?? ""} className="input w-auto" aria-label="Status"><option value="">All statuses</option>{(def.statusOptions ?? ["Pending", "Partially Collected", "Collected", "Overdue"]).map((x) => <option key={x}>{x}</option>)}</select>}
          {has("year") && <select name="year" defaultValue={f.year ?? (slug === "monthly-summary" ? years[0] : "")} className="input w-auto" aria-label="Year">{slug !== "monthly-summary" && <option value="">All years</option>}{years.map((y) => <option key={y}>{y}</option>)}</select>}
          <input name="q" defaultValue={f.q ?? ""} placeholder="Search…" className="input w-44" aria-label="Search" />
          <button className="btn-primary">Apply</button>
          <Link href={`/reports/${slug}`} className="btn-ghost">Reset</Link>
        </form>
      </div>
      <div className="hidden print:block print:mb-3"><p className="text-sm font-semibold">{s.companyName}</p></div>
      <Card bodyClass="">
        {r.rows.length === 0 ? <EmptyState title="No records match these filters" /> : (
          <div className="table-wrap"><table className="tbl text-xs sm:text-sm">
            <thead><tr>{r.columns.map((c) => <th key={c.key} className={clsx(numeric(c.type) && "text-right")}>{c.label}{c.type === "money" ? " (₱)" : ""}</th>)}</tr></thead>
            <tbody>{r.rows.map((row, i) => (
              <tr key={i} className={clsx(String(row[r.columns[0].key]).startsWith("TOTAL") && "bg-slate-50 font-semibold")}>
                {r.columns.map((c) => <td key={c.key} className={clsx(numeric(c.type) && "num", c.type === "money" && Number(row[c.key]) < 0 && "text-out")}>{formatCell(row[c.key], c.type)}</td>)}
              </tr>))}
            </tbody>
            {r.totals && <tfoot><tr className="bg-slate-100 font-semibold">{r.columns.map((c) => <td key={c.key} className={clsx("border-t-2 border-slate-300 px-3 py-2.5", numeric(c.type) && "num")}>{formatCell(r.totals![c.key], c.type)}</td>)}</tr></tfoot>}
          </table></div>
        )}
      </Card>
      {r.notes && r.notes.length > 0 && <ul className="mt-3 space-y-1 text-xs text-slate-500">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      <p className="mt-2 text-xs text-slate-400">{r.rows.length} row(s)</p>
    </>
  );
}
