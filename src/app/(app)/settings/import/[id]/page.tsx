import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { sheetCounts } from "@/lib/import/commit";
import { SHEET_LABELS, type ParsedWorkbook, type SheetKey, type ImportRow } from "@/lib/import/parse";
import { formatDate } from "@/lib/dates";
import { peso } from "@/lib/money";
import { Card, Badge, Alert } from "@/components/ui";
import { DeleteButton } from "@/components/client";
import { ImportCommitForm } from "./ImportCommitForm";
import { discardImportAction, rollbackImportAction } from "../actions";

/** One readable line per imported row, for the preview table. */
function describe(sheet: SheetKey, r: ImportRow): string {
  const d = r.data as Record<string, unknown>;
  const m = (k: string) => (d[k] === null || d[k] === undefined ? "—" : peso(d[k] as number));
  switch (sheet) {
    case "expenses": return `${formatDate(d.date as string)} · ${d.vehicle} · ${d.category} · ${d.description} · ${m("amount")}${d.odometer ? ` · ${d.odometer} km` : ""}`;
    case "collections": return `${d.date ? formatDate(d.date as string) : "not collected"} · ${d.billingPeriod ?? "(no period)"} · net ${m("netAmount")}${d.taxAmount ? ` · tax ${m("taxAmount")}` : ""}${d.excluded ? " · EXCLUDED" : ""}`;
    case "bank": return `${formatDate(d.date as string)} · ${d.description} · OUT ${m("cashOut")} · IN ${m("cashIn")} · affects: ${d.affectsBalance ? "Yes" : "No"}`;
    case "budget": return `${formatDate(d.date as string)} · ${String(d.type).replace("_", " ").toLowerCase()} ${m("amount")}${d.dateCoverage ? ` · ${d.dateCoverage}` : ""}${d.statedBalance !== null ? ` · source bal. ${m("statedBalance")}` : ""}`;
    case "vat": return `Q${d.quarter} ${d.year} · due ${formatDate(d.dueDate as string)} · payable ${m("payable")} · remitted ${m("remitted")}`;
    case "fees": return `${d.month}/${d.year} · ${m("feeAmount")} · ${d.paid ? "paid" : "unpaid"}`;
    case "odometer": return `${d.vehicle} · ${formatDate(d.date as string)} · ${d.reading ?? "no reading"} km`;
  }
}

export default async function ImportPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sheet?: string; show?: string; done?: string }> }) {
  await requirePage("import");
  const { id } = await params;
  const q = await searchParams;
  const [batch] = await db.select().from(schema.importBatches).where(eq(schema.importBatches.id, id));
  if (!batch) notFound();
  const p = batch.payload as ParsedWorkbook;
  const counts = sheetCounts(p);
  const sheet = (q.sheet as SheetKey) || counts.find((c) => c.total)?.key || "expenses";
  const rows = (p[sheet] as unknown as ImportRow[]).filter((r) =>
    q.show === "errors" ? r.errors.length : q.show === "warnings" ? r.warnings.length : q.show === "duplicates" ? !!r.duplicateOf : true);
  const summary = batch.summary as { counts?: Record<string, number> } | null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{batch.fileName}</h2><p className="text-sm text-slate-500">Status: <Badge color={batch.status === "COMMITTED" ? "green" : batch.status === "PREVIEW" ? "amber" : "gray"}>{batch.status.replace("_", " ")}</Badge></p></div>
        <Link href="/settings/import" className="btn-ghost">All imports</Link>
      </div>
      {q.done && <Alert level="success">Import complete. All dashboards, summaries and reports now include these records.</Alert>}
      {batch.status === "COMMITTED" && summary?.counts && (
        <Card title="Imported">
          <p className="text-sm">{Object.entries(summary.counts).map(([k, n]) => `${SHEET_LABELS[k as SheetKey]}: ${n}`).join(" · ")}</p>
          <div className="mt-3"><DeleteButton action={rollbackImportAction} id={id} small={false} label="Undo this import" confirmText="Remove every record this import created?" /></div>
        </Card>
      )}
      {p.notes.length > 0 && <div className="space-y-2">{p.notes.map((n, i) => <Alert key={i} level={n.level === "warning" ? "warning" : "info"}>{n.text}</Alert>)}</div>}

      <Card title="Validation summary" bodyClass="">
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Sheet</th><th className="text-right">Rows found</th><th className="text-right">Ready to import</th><th className="text-right">Already in system</th><th className="text-right">Errors</th><th className="text-right">With warnings</th></tr></thead>
          <tbody>{counts.map((c) => (
            <tr key={c.key} className={sheet === c.key ? "bg-brand-50/50" : ""}>
              <td><Link className="font-medium text-brand-700 hover:underline" href={`?sheet=${c.key}`}>{c.label}</Link></td>
              <td className="num">{c.total}</td><td className="num font-semibold text-in">{c.ready}</td>
              <td className="num">{c.duplicates ? <Link href={`?sheet=${c.key}&show=duplicates`} className="text-amber-700 hover:underline">{c.duplicates}</Link> : 0}</td>
              <td className="num">{c.errors ? <Link href={`?sheet=${c.key}&show=errors`} className="font-semibold text-out hover:underline">{c.errors}</Link> : 0}</td>
              <td className="num">{c.warnings ? <Link href={`?sheet=${c.key}&show=warnings`} className="text-amber-700 hover:underline">{c.warnings}</Link> : 0}</td>
            </tr>))}
          </tbody>
        </table></div>
        {p.bankOpening && <p className="px-4 py-2 text-xs text-slate-500">Bank beginning balance: {peso(p.bankOpening.balance)} as of {formatDate(p.bankOpening.date)}. Budget beginning balance: {p.budgetBeginning ? `${peso(p.budgetBeginning.balance)}${p.budgetBeginning.date ? ` as of ${formatDate(p.budgetBeginning.date)}` : ""}` : "not found"}.</p>}
      </Card>

      {batch.status === "PREVIEW" && (
        <Card title="Confirm import">
          <ImportCommitForm batchId={id} sheets={counts.filter((c) => c.ready > 0).map((c) => ({ key: c.key, label: `${c.label} (${c.ready})` }))} />
          <div className="mt-3"><DeleteButton action={discardImportAction} id={id} label="Discard this preview" confirmText="Discard?" /></div>
        </Card>
      )}

      <Card title={`Review rows — ${SHEET_LABELS[sheet]}`} bodyClass=""
        actions={<div className="flex gap-1 text-xs">{[["", "All"], ["errors", "Errors"], ["warnings", "Warnings"], ["duplicates", "Duplicates"]].map(([v, l]) => (
          <Link key={v} href={`?sheet=${sheet}${v ? `&show=${v}` : ""}`} className={(q.show ?? "") === v ? "btn-primary btn-sm" : "btn-ghost btn-sm"}>{l}</Link>))}</div>}>
        <div className="table-wrap max-h-[36rem] overflow-y-auto"><table className="tbl text-xs">
          <thead className="sticky top-0"><tr><th>Row</th><th>Status</th><th>Data</th><th>Messages</th></tr></thead>
          <tbody>{rows.slice(0, 1000).map((r) => (
            <tr key={r.ref}>
              <td className="whitespace-nowrap text-slate-500">{r.ref.replace(/^.*!/, "")}</td>
              <td>{r.errors.length ? <Badge color="red">Error</Badge> : r.duplicateOf ? <Badge color="amber">Skip — exists</Badge> : <Badge color="green">Import</Badge>}</td>
              <td>{describe(sheet, r)}</td>
              <td className="text-slate-600">
                {r.errors.map((m, i) => <div key={"e" + i} className="font-medium text-out">{m}</div>)}
                {r.duplicateOf && <div className="text-amber-700">{r.duplicateOf}</div>}
                {r.warnings.map((m, i) => <div key={"w" + i}>{m}</div>)}
              </td>
            </tr>))}
          </tbody>
        </table></div>
        {rows.length === 0 && <p className="p-4 text-sm text-slate-500">Nothing to show.</p>}
      </Card>
    </div>
  );
}
