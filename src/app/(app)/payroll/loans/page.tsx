import Link from "next/link";
import { loansWithBalance, LOAN_LABELS } from "@/lib/server/payroll";
import { formatDate } from "@/lib/dates";
import { peso } from "@/lib/money";
import { Card, Money, Badge, EmptyState, KpiCard } from "@/components/ui";

export const metadata = { title: "Loans & cash advances" };

export default async function LoansPage() {
  const loans = await loansWithBalance();
  const open = loans.filter((l) => l.active && l.balance > 0);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Outstanding balance" value={open.reduce((a, l) => a + l.balance, 0)} hint={`${open.length} open loan(s) / cash advance(s)`} />
        <KpiCard label="Total lent" value={loans.reduce((a, l) => a + l.principalC, 0)} />
        <KpiCard label="Collected through payroll" value={loans.reduce((a, l) => a + l.paid, 0)} tone="in" />
      </div>
      <Card title="All loans & cash advances" bodyClass="">
        {loans.length === 0 ? <EmptyState title="None yet">Add one from an employee&apos;s page.</EmptyState> : (
          <div className="table-wrap"><table className="tbl text-sm">
            <thead><tr><th>Employee</th><th>Type</th><th>Description</th><th>From</th><th className="text-right">Amount</th><th className="text-right">Per run</th><th className="text-right">Deducted</th><th className="text-right">Balance</th></tr></thead>
            <tbody>{loans.map((l) => (
              <tr key={l.id}><td><Link className="text-brand-700 hover:underline" href={`/payroll/employees/${l.employeeId}`}>{l.employeeName}</Link></td><td>{LOAN_LABELS[l.type]} {!l.active && <Badge>Inactive</Badge>}</td><td>{l.description}</td><td>{formatDate(l.startDate)}</td>
                <td className="num"><Money value={l.principalC} /></td><td className="num"><Money value={l.perRunC} /></td><td className="num"><Money value={l.paid} /></td>
                <td className="num font-semibold">{l.balance === 0 ? <Badge color="green">Paid</Badge> : peso(l.balance)}</td></tr>))}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
