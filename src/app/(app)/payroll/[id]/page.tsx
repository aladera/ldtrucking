import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, UserPlus } from "lucide-react";
import { getRun, listEmployees } from "@/lib/server/payroll";
import { auditTrail } from "@/lib/server/queries/audit";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate } from "@/lib/dates";
import { amount, peso, toCents } from "@/lib/money";
import { Card, Badge, Alert, KpiCard } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton, ActionButton } from "@/components/client";
import { AuditTrail } from "@/components/AuditTrail";
import { RunGrid, type GridRow } from "./RunGrid";
import { reopenRunAction, deleteRunAction, updateRunSettingsAction, addMissingEmployeesAction, removeItemAction } from "../actions";

export const metadata = { title: "Pay run" };

const num = (s: string) => { const n = Number(s); return n ? String(n) : ""; };
const amt = (s: string) => { const c = toCents(s); return c ? (c / 100).toFixed(2) : ""; };

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const q = await searchParams;
  const data = await getRun(id);
  if (!data) notFound();
  const { run, items } = data;
  const draft = run.status === "DRAFT";
  const [active, trail] = await Promise.all([listEmployees(true), auditTrail("payroll_run", id)]);
  const missing = active.filter((e) => !items.some((i) => i.employeeId === e.id)).length;
  const sum = (k: keyof (typeof items)[number]) => items.reduce((a, i) => a + toCents(String(i[k])), 0);
  const ee = sum("sssEe") + sum("phicEe") + sum("hdmfEe");
  const er = sum("sssEr") + sum("ec") + sum("phicEr") + sum("hdmfEr");

  const rows: GridRow[] = items.map((i) => ({
    id: i.id, name: i.name, position: i.position, vehicle: i.vehicle, isMwe: i.isMinimumWageEarner,
    daysWorked: num(i.daysWorked), trips: i.trips ? String(i.trips) : "", otHours: num(i.otHours),
    otherTaxable: amt(i.otherTaxable), otherNonTaxable: amt(i.otherNonTaxable), otherDeductions: amt(i.otherDeductions), remarks: i.remarks ?? "",
    basicPay: amount(toCents(i.basicPay)), tripPay: amount(toCents(i.tripPay)), otPay: amount(toCents(i.otPay)), thirteenth: amount(toCents(i.thirteenthMonth)),
    gross: amount(toCents(i.gross)), sss: amount(toCents(i.sssEe)), phic: amount(toCents(i.phicEe)), hdmf: amount(toCents(i.hdmfEe)),
    tax: amount(toCents(i.withholdingTax)), loans: amount(toCents(i.loanDeductions) + toCents(i.otherDeductions)), net: amount(toCents(i.netPay)), netNegative: toCents(i.netPay) < 0,
  }));
  const saved = sp(q, "saved");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Pay run {formatDate(run.periodStart)} – {formatDate(run.periodEnd)}</h2>
          <p className="text-sm text-slate-500">Pay date {formatDate(run.payDate)} · {draft ? <Badge color="amber">Draft</Badge> : <Badge color="green">Finalized</Badge>}
            {run.deductContributions && <> · <Badge color="blue">Contributions deducted</Badge></>}{run.includeThirteenth && <> · <Badge color="purple">13th month</Badge></>}</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a className="btn-secondary" href={`/api/payroll/${id}/payslips`}><FileText className="h-4 w-4" />Payslips (PDF)</a>
          <Link className="btn-secondary" href={`/reports/payroll-register?from=${run.payDate}&to=${run.payDate}`}>Payroll register</Link>
          {!draft && <DeleteButton action={reopenRunAction} id={id} small={false} label="Reopen" confirmText="Reopen? The expenses it posted will be removed until you finalize again." />}
          {draft && <DeleteButton action={deleteRunAction} id={id} small={false} label="Delete draft" confirmText="Delete this draft pay run?" />}
        </div>
      </div>

      {saved === "finalized" && <Alert level="success">Pay run finalized. {peso(Number(sp(q, "posted") ?? 0))} was posted to Expenses (salaries, overtime, trip pay and employer contributions, per vehicle).</Alert>}
      {saved === "reopened" && <Alert level="info">Pay run reopened — its posted expenses were removed. Finalize again when done.</Alert>}
      {saved === "grid" && <Alert level="success">Saved and recalculated.</Alert>}
      {draft && missing > 0 && <Alert level="warning">{missing} active employee(s) with a pay rate are not in this run. <ActionButton action={addMissingEmployeesAction} args={[id]} className="ml-1 font-semibold underline"><UserPlus className="inline h-3.5 w-3.5" /> Add them</ActionButton></Alert>}
      {!run.deductContributions && <Alert level="info">Government contributions are not deducted in this run. They are deducted in the run marked “Deduct contributions” — normally the last pay run of the month — based on the whole month&apos;s pay.</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="Gross pay" value={sum("gross")} tone="out" />
        <KpiCard label="Employee contributions" value={ee} hint="SSS + PhilHealth + Pag-IBIG" />
        <KpiCard label="Withholding tax" value={sum("withholdingTax")} />
        <KpiCard label="Net pay to release" value={sum("netPay")} />
        <KpiCard label="Employer contributions" value={er} tone="out" hint="SSS + EC + PhilHealth + Pag-IBIG" />
      </div>

      <Card title={draft ? "Attendance, trips & overtime — enter, then Save & recalculate" : "Payroll"} bodyClass="">
        <RunGrid runId={id} rows={rows} editable={draft} />
        <p className="px-4 pb-3 text-xs text-slate-500">Basic = days × daily rate · OT = hours × (daily rate ÷ 8 × 125%) unless a fixed OT rate is set · “Other pay” is taxable (e.g. holiday pay, allowance) · “Non-taxable” is e.g. de minimis benefits · MWE = minimum wage earner (no withholding tax).</p>
      </Card>

      {draft && (
        <div className="grid gap-6 lg:grid-cols-2">
          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">Run settings (period, pay date, contributions, 13th month)</summary>
            <div className="mt-4">
              <SimpleForm action={updateRunSettingsAction} hidden={{ id }} columns={2} compact submitLabel="Save settings & recalculate"
                initial={{ periodStart: run.periodStart, periodEnd: run.periodEnd, payDate: run.payDate, deductContributions: run.deductContributions, includeThirteenth: run.includeThirteenth, notes: run.notes ?? "" }}
                fields={[
                  { name: "periodStart", label: "Period start", type: "date", required: true },
                  { name: "periodEnd", label: "Period end", type: "date", required: true },
                  { name: "payDate", label: "Pay date", type: "date", required: true },
                  { name: "notes", label: "Notes" },
                  { name: "deductContributions", label: "Deduct SSS / PhilHealth / Pag-IBIG", type: "checkbox" },
                  { name: "includeThirteenth", label: "Include 13th-month pay balance", type: "checkbox" },
                ]} />
            </div>
          </details>
          <details className="card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">Remove an employee from this run</summary>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {items.map((i) => <li key={i.id} className="flex items-center justify-between py-1.5"><span>{i.name}</span><DeleteButton action={removeItemAction} id={i.id} label="Remove" confirmText="Remove?" /></li>)}
            </ul>
          </details>
        </div>
      )}

      <Card title="Loan & cash-advance deductions in this run" bodyClass="">
        {items.every((i) => i.loans.length === 0) ? <p className="p-4 text-sm text-slate-500">None.</p> : (
          <table className="tbl text-sm"><thead><tr><th>Employee</th><th>Loan</th><th className="text-right">Deducted</th></tr></thead>
            <tbody>{items.flatMap((i) => i.loans.map((l) => <tr key={l.id}><td>{i.name}</td><td>{l.description ?? l.type.replace("_", " ").toLowerCase()}</td><td className="num">{peso(toCents(l.amount))}</td></tr>))}</tbody></table>
        )}
      </Card>
      <Card title="History"><AuditTrail rows={trail} /></Card>
    </div>
  );
}
