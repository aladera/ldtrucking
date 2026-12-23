import Link from "next/link";
import { listEmployees } from "@/lib/server/payroll";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { missingGovIds } from "@/lib/employees";
import { Card, Money, Badge, Alert, EmptyState } from "@/components/ui";

export const metadata = { title: "Pay rates" };

export default async function PayRatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const emps = (await listEmployees()).filter((e) => e.active || sp(params, "all") === "1");
  const noRate = emps.filter((e) => e.active && e.dailyRateC <= 0 && e.tripRateC <= 0);
  return (
    <div className="space-y-6">
            {noRate.length > 0 && <Alert level="warning">{noRate.length} active employee(s) have no pay rate yet and are left out of pay runs: {noRate.map((e) => e.name).join("; ")}</Alert>}
      <Card title="Pay rates" bodyClass=""
        actions={<div className="flex gap-3 text-sm">
          <Link href={sp(params, "all") === "1" ? "/payroll/employees" : "/payroll/employees?all=1"} className="text-brand-700 hover:underline">{sp(params, "all") === "1" ? "Active only" : "Include inactive"}</Link>
          <Link href="/employees/new" className="text-brand-700 hover:underline">+ Add employee</Link>
        </div>}>
        {emps.length === 0 ? <EmptyState title="No employees yet">Add your drivers and helpers in the <Link href="/employees" className="font-medium text-brand-700 underline">Employees</Link> module first.</EmptyState> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Name</th><th>Position</th><th>Vehicle</th><th className="text-right">Daily rate</th><th className="text-right">Trip rate</th><th className="text-right">OT / hr</th><th>Gov&apos;t numbers</th><th>Status</th><th></th></tr></thead>
            <tbody>{emps.map((e) => {
              const missing = missingGovIds(e);
              const none = e.dailyRateC <= 0 && e.tripRateC <= 0;
              return (
                <tr key={e.id}>
                  <td><Link href={`/employees/${e.id}#edit`} className="font-medium text-brand-700 hover:underline" title="Open the employee record to edit">{e.name}</Link>{e.employeeNo && <div className="text-xs text-slate-500">#{e.employeeNo}</div>}</td>
                  <td>{e.position}{e.isMinimumWageEarner && <> <Badge color="gray" title="Minimum wage earner">MWE</Badge></>}</td>
                  <td>{VEHICLE_LABELS[e.vehicle]}</td>
                  {none ? <td colSpan={3} className="text-right"><Link href={`/employees/${e.id}#edit`} className="text-sm font-medium text-amber-700 hover:underline">Set pay rate →</Link></td> : <>
                    <td className="num"><Money value={e.dailyRateC || null} /></td>
                    <td className="num"><Money value={e.tripRateC || null} /></td>
                    <td className="num">{e.otHourlyRateC ? <Money value={e.otHourlyRateC} /> : <span className="text-xs text-slate-400">auto</span>}</td>
                  </>}
                  <td>{missing.length === 0 ? <Badge color="green">Complete</Badge> : <Link href={`/employees/${e.id}`}><Badge color="amber" title={`Missing: ${missing.join(", ")} — add them in the employee record`}>{missing.length} missing</Badge></Link>}</td>
                  <td>{e.active ? <Badge color="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
                  <td><Link href={`/payroll/employees/${e.id}`} className="whitespace-nowrap text-xs text-brand-700 hover:underline">Loans & payslips</Link></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
      <p className="text-sm text-slate-500">Pay rates are entered in each <Link href="/employees" className="text-brand-700 underline">employee record</Link> (click a name to edit). Loans, cash advances and payslips are managed here.</p>
    </div>
  );
}
