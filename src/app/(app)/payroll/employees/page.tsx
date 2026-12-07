import Link from "next/link";
import { listEmployees } from "@/lib/server/payroll";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { Card, Money, Badge, Alert, EmptyState } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveEmployeeAction } from "../actions";
import { employeeFields } from "../fields";

export const metadata = { title: "Employees" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const emps = await listEmployees();
  return (
    <div className="space-y-6">
      {sp(params, "saved") && <Alert level="success">Employee saved.</Alert>}
      <Card title={`Employees (${emps.filter((e) => e.active).length} active)`} bodyClass="">
        {emps.length === 0 ? <EmptyState title="No employees yet">Add your drivers and helpers below.</EmptyState> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Name</th><th>Position</th><th>Vehicle</th><th className="text-right">Daily rate</th><th className="text-right">Trip rate</th><th>Gov&apos;t numbers</th><th>Status</th></tr></thead>
            <tbody>{emps.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/payroll/employees/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.name}</Link>{e.employeeNo && <div className="text-xs text-slate-500">#{e.employeeNo}</div>}</td>
                <td>{e.position}{e.isMinimumWageEarner && <> <Badge color="gray" title="Minimum wage earner">MWE</Badge></>}</td>
                <td>{VEHICLE_LABELS[e.vehicle]}</td>
                <td className="num"><Money value={e.dailyRateC} /></td>
                <td className="num"><Money value={e.tripRateC || null} /></td>
                <td className="text-xs">{[["SSS", e.sssNo], ["PH", e.philhealthNo], ["HDMF", e.pagibigNo], ["TIN", e.tin]].map(([l, v]) => <span key={l} className={v ? "mr-2 text-slate-600" : "mr-2 text-amber-600"}>{l}{v ? " ✓" : " –"}</span>)}</td>
                <td>{e.active ? <Badge color="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </Card>
      <Card title="Add employee">
        <SimpleForm action={saveEmployeeAction} fields={employeeFields} initial={{ active: true, position: "Driver", vehicle: "SHARED" }} submitLabel="Add employee" />
      </Card>
    </div>
  );
}
