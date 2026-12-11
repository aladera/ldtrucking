import Link from "next/link";
import { Plus, Download } from "lucide-react";
import { listEmployeeProfiles, employeeCounts } from "@/lib/server/employees";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { employeeExpiries, missingGovIds, serviceLength, POSITIONS } from "@/lib/employees";
import { formatDate, todayISO } from "@/lib/dates";
import { Card, PageHeader, Badge, Alert, EmptyState } from "@/components/ui";

export const metadata = { title: "Employees" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const status = (sp(params, "status") ?? "active") as "active" | "inactive" | "all";
  const f = { q: sp(params, "q"), status, position: sp(params, "position") };
  const [emps, counts] = await Promise.all([listEmployeeProfiles(f), employeeCounts()]);
  const today = todayISO();
  const filtered = !!(f.q || f.position || status !== "active");
  const attention = emps.filter((e) => e.active && employeeExpiries(e, today).some((x) => x.state !== "ok")).length;

  return (
    <>
      <PageHeader title="Employees" subtitle="Drivers, helpers and staff — personal details, government numbers, licenses and documents."
        actions={<>
          <Link className="btn-secondary" href="/reports/employee-masterlist"><Download className="h-4 w-4" />Masterlist / export</Link>
          <Link className="btn-primary" href="/employees/new"><Plus className="h-4 w-4" />Add employee</Link>
        </>} />
      {sp(params, "saved") === "deleted" && <div className="mb-4"><Alert level="success">Employee removed.</Alert></div>}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Active employees" value={counts.active} />
        <Stat label="Drivers" value={counts.byPosition["Driver"] ?? 0} />
        <Stat label="Helpers" value={counts.byPosition["Helper"] ?? 0} />
        <Stat label="Inactive / separated" value={counts.inactive} muted />
      </div>

      <form className="card no-print mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5" method="get">
        <input name="q" defaultValue={f.q} placeholder="Search name, employee no., mobile, license…" className="input lg:col-span-2" aria-label="Search" />
        <select name="position" defaultValue={f.position ?? ""} className="input" aria-label="Position">
          <option value="">All positions</option>
          {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select name="status" defaultValue={status} className="input" aria-label="Status">
          <option value="active">Active only</option>
          <option value="inactive">Inactive / separated</option>
          <option value="all">All employees</option>
        </select>
        <div className="flex gap-2">
          <button className="btn-primary">Apply</button>
          {filtered && <Link href="/employees" className="btn-ghost">Clear</Link>}
        </div>
      </form>

      {attention > 0 && (
        <div className="mb-4"><Alert level="warning">{attention} employee(s) have a license or clearance that is expired or expiring within 30 days.</Alert></div>
      )}

      <Card bodyClass="">
        {emps.length === 0 ? (
          <EmptyState title={filtered ? "No employees match these filters" : "No employees yet"}>
            {filtered ? "Try clearing the filters." : <>Add your drivers, helpers and office staff with <Link href="/employees/new" className="font-medium text-brand-700 underline">Add employee</Link>.</>}
          </EmptyState>
        ) : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Name</th><th>Position</th><th>Vehicle</th><th>Mobile</th><th>Date hired</th><th>Gov&apos;t numbers</th><th>License & clearances</th><th>Status</th></tr></thead>
            <tbody>{emps.map((e) => {
              const missing = missingGovIds(e);
              const exp = employeeExpiries(e, today);
              const worst = exp.find((x) => x.state !== "ok");
              return (
                <tr key={e.id}>
                  <td>
                    <Link href={`/employees/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.name}</Link>
                    <div className="text-xs text-slate-500">{[e.employeeNo && `#${e.employeeNo}`, e.nickname && `“${e.nickname}”`].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{e.position}{e.employmentType && <div className="text-xs text-slate-500">{e.employmentType}</div>}</td>
                  <td>{VEHICLE_LABELS[e.vehicle]}</td>
                  <td className="whitespace-nowrap">{e.mobile ?? <span className="text-slate-400">—</span>}</td>
                  <td className="whitespace-nowrap">{e.hireDate ? <>{formatDate(e.hireDate)}<div className="text-xs text-slate-500">{serviceLength(e.hireDate, e.dateSeparated ?? today)}</div></> : <span className="text-slate-400">—</span>}</td>
                  <td>{missing.length === 0 ? <Badge color="green">Complete</Badge> : <Badge color="amber" title={`Missing: ${missing.join(", ")}`}>{missing.length} missing</Badge>}</td>
                  <td>
                    {exp.length === 0 ? <span className="text-xs text-slate-400">Not recorded</span>
                      : worst ? <Badge color={worst.state === "expired" ? "red" : "amber"}>{worst.label} {worst.state === "expired" ? "expired" : `expires in ${worst.days}d`}</Badge>
                      : <Badge color="green">All valid</Badge>}
                  </td>
                  <td>{e.active ? <Badge color="green">Active</Badge> : <Badge>{e.dateSeparated ? `Separated ${formatDate(e.dateSeparated)}` : "Inactive"}</Badge>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, muted }: { label: string; value: number; muted?: boolean }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={muted ? "mt-1 text-2xl font-semibold text-slate-400" : "mt-1 text-2xl font-semibold text-slate-900"}>{value}</p>
    </div>
  );
}
