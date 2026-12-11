import Link from "next/link";
import { listRuns, listEmployees } from "@/lib/server/payroll";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, todayISO, addDays, endOfMonth } from "@/lib/dates";
import { weekOf } from "@/lib/payroll";
import { toCents } from "@/lib/money";
import { Card, Money, Badge, Alert, EmptyState } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { createRunAction } from "./actions";

export const metadata = { title: "Payroll" };

export default async function PayrollRunsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const [runs, emps] = await Promise.all([listRuns(), listEmployees(true)]);
  // default: the most recent full week (Mon–Sun) before today; paid the next day
  const lastWeek = weekOf(addDays(todayISO(), -7));
  const payDate = addDays(lastWeek.end, 1);
  const lastRunOfMonth = addDays(payDate, 7) > endOfMonth(payDate);
  return (
    <div className="space-y-6">
      {sp(params, "saved") === "deleted" && <Alert level="success">Draft pay run deleted.</Alert>}
      {emps.length === 0 && <Alert level="warning">Before creating a pay run, add your drivers and helpers under <Link className="font-semibold underline" href="/employees">Employees</Link>, then set their daily or trip rate under <Link className="font-semibold underline" href="/payroll/employees">Pay rates</Link>.</Alert>}
      <Card title="New weekly pay run">
        <SimpleForm action={createRunAction} columns={3} submitLabel="Create pay run"
          initial={{ periodStart: lastWeek.start, periodEnd: lastWeek.end, payDate, deductContributions: lastRunOfMonth }}
          fields={[
            { name: "periodStart", label: "Period start (Monday)", type: "date", required: true },
            { name: "periodEnd", label: "Period end (Sunday)", type: "date", required: true },
            { name: "payDate", label: "Pay date", type: "date", required: true, hint: "Contributions and tax follow the month of the pay date" },
            { name: "deductContributions", label: "Deduct SSS / PhilHealth / Pag-IBIG in this run (last pay run of the month)", type: "checkbox", span: 2 },
            { name: "includeThirteenth", label: "Include 13th-month pay balance", type: "checkbox" },
            { name: "notes", label: "Notes", span: 3, max: 1000 },
          ]} />
        <p className="mt-3 text-xs text-slate-500">Every active employee is added. You then enter days worked, trips and overtime hours, check the figures, and finalize.</p>
      </Card>
      <Card title="Pay runs" bodyClass="">
        {runs.length === 0 ? <EmptyState title="No pay runs yet" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Period</th><th>Pay date</th><th>Status</th><th className="text-right">Employees</th><th className="text-right">Gross pay</th><th className="text-right">Net pay</th><th>Includes</th></tr></thead>
            <tbody>{runs.map(({ run, employees, gross, net }) => (
              <tr key={run.id}>
                <td><Link href={`/payroll/${run.id}`} className="font-medium text-brand-700 hover:underline">{formatDate(run.periodStart)} – {formatDate(run.periodEnd)}</Link></td>
                <td>{formatDate(run.payDate)}</td>
                <td>{run.status === "FINALIZED" ? <Badge color="green">Finalized</Badge> : <Badge color="amber">Draft</Badge>}</td>
                <td className="num">{employees}</td>
                <td className="num"><Money value={toCents(gross)} tone="out" /></td>
                <td className="num"><Money value={toCents(net)} /></td>
                <td className="text-xs text-slate-500">{[run.deductContributions && "Contributions", run.includeThirteenth && "13th month"].filter(Boolean).join(", ") || "—"}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
