import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Wallet, Phone, AlertTriangle } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getEmployee } from "@/lib/server/payroll";
import { attachmentsFor } from "@/lib/server/queries/expenses";
import { auditTrail } from "@/lib/server/queries/audit";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { employeeExpiries, missingGovIds, serviceLength, yearsBetween, EXPIRY_DOCS } from "@/lib/employees";
import { formatDate, todayISO } from "@/lib/dates";
import { peso, toCents, toCentsOrNull, centsInput } from "@/lib/money";
import { Card, Alert, Badge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AttachmentList } from "@/components/Attachments";
import { AuditTrail } from "@/components/AuditTrail";
import { saveEmployeeProfileAction, uploadEmployeeDocsAction, deleteEmployeeDocAction } from "../actions";
import { employeeFields } from "../fields";

export const metadata = { title: "Employee" };

export default async function EmployeeProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requirePage("employees");
  const { id } = await params;
  const q = await searchParams;
  const e = await getEmployee(id);
  if (!e) notFound();
  const [docs, trail] = await Promise.all([attachmentsFor("employee", id), auditTrail("employee", id)]);
  const today = todayISO();
  const exp = employeeExpiries(e, today);
  const missing = missingGovIds(e);
  const showPay = can(user.role, "payroll");
  const daily = toCents(e.dailyRate), trip = toCents(e.tripRate);
  const saved = sp(q, "saved");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/employees" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />All employees</Link>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{e.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {e.position}{e.employmentType && <> · {e.employmentType}</>} · {VEHICLE_LABELS[e.vehicle]}
            {e.active ? <Badge color="green">Active</Badge> : <Badge>{e.dateSeparated ? `Separated ${formatDate(e.dateSeparated)}` : "Inactive"}</Badge>}
          </p>
        </div>
        {showPay && <Link href={`/payroll/employees/${id}`} className="btn-secondary"><Wallet className="h-4 w-4" />Loans & payslips</Link>}
      </div>

      {saved === "new" && <Alert level="success">Employee added.{showPay && !daily && !trip && <> No pay rate yet — add it in <a href="#edit" className="font-medium underline">Edit employee record → Pay</a> so they are included in pay runs.</>}</Alert>}
      {saved === "1" && <Alert level="success">Employee record saved.</Alert>}
      {saved === "docs" && <Alert level="success">Document uploaded.</Alert>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Summary">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item label="Employee no.">{e.employeeNo}</Item>
            <Item label="Nickname">{e.nickname}</Item>
            <Item label="Date hired">{e.hireDate && <>{formatDate(e.hireDate)}<span className="block text-xs text-slate-500">{serviceLength(e.hireDate, e.dateSeparated ?? today)} of service</span></>}</Item>
            <Item label="Age">{e.birthDate && <>{yearsBetween(e.birthDate, today)}<span className="block text-xs text-slate-500">Born {formatDate(e.birthDate)}</span></>}</Item>
            <Item label="Mobile">{e.mobile && <a href={`tel:${e.mobile.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><Phone className="h-3.5 w-3.5" />{e.mobile}</a>}</Item>
            <Item label="Civil status">{e.civilStatus}</Item>
            <div className="col-span-2"><Item label="Emergency contact">{e.emergencyName && <>{e.emergencyName}{e.emergencyRelationship && ` (${e.emergencyRelationship})`}{e.emergencyPhone && <span className="block text-xs text-slate-500">{e.emergencyPhone}</span>}</>}</Item></div>
            {showPay && <div className="col-span-2"><Item label="Pay">{daily || trip ? <>{daily > 0 && `${peso(daily)}/day`}{daily > 0 && trip > 0 && " · "}{trip > 0 && `${peso(trip)}/trip`}{e.isMinimumWageEarner && " · MWE"}</> : <a href="#edit" className="text-amber-700 hover:underline">No pay rate yet — not included in pay runs</a>}</Item></div>}
          </dl>
        </Card>

        <Card title="License & clearances">
          <ul className="space-y-2 text-sm">
            {EXPIRY_DOCS.map((d) => {
              const x = exp.find((y) => y.key === d.key);
              return (
                <li key={d.key} className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">{d.label}</span>
                  {!x ? <span className="text-xs text-slate-400">Not recorded</span>
                    : <span className="text-right">
                        <Badge color={x.state === "expired" ? "red" : x.state === "soon" ? "amber" : "green"}>{x.state === "expired" ? `Expired ${-x.days}d ago` : x.state === "soon" ? `${x.days}d left` : "Valid"}</Badge>
                        <span className="block text-xs text-slate-500">{formatDate(x.date)}</span>
                      </span>}
                </li>
              );
            })}
          </ul>
          {e.licenseNo && <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">License {e.licenseNo}{e.licenseType && ` · ${e.licenseType}`}{e.licenseRestrictions && ` · Codes ${e.licenseRestrictions}`}</p>}
        </Card>

        <Card title="Government numbers">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item label="SSS">{e.sssNo}</Item>
            <Item label="PhilHealth">{e.philhealthNo}</Item>
            <Item label="Pag-IBIG">{e.pagibigNo}</Item>
            <Item label="TIN">{e.tin}</Item>
          </dl>
          {missing.length > 0 && <p className="mt-3 flex items-start gap-1 border-t border-slate-100 pt-3 text-xs text-amber-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Missing {missing.join(", ")} — needed for remittance reports.</p>}
        </Card>
      </div>

      <div id="edit" className="scroll-mt-4">
        <Card title="Edit employee record">
          <SimpleForm action={saveEmployeeProfileAction} hidden={showPay ? { id, _pay: "1" } : { id }} fields={employeeFields(showPay)} submitLabel="Save employee" cancelHref="/employees"
            initial={formInitial(e, showPay) as never} />
        </Card>
      </div>

      <div id="documents">
        <Card title={`Documents (${docs.length})`}>
          <p className="mb-3 text-sm text-slate-500">Keep copies of the employee&apos;s IDs, license, NBI clearance, drug test, medical certificate and contract here.</p>
          <AttachmentList items={docs} canEdit deleteAction={deleteEmployeeDocAction} />
          <div className="mt-4 border-t border-slate-100 pt-4">
            <SimpleForm action={uploadEmployeeDocsAction} hidden={{ id }} fields={[]} attachments="Upload documents" submitLabel="Upload" compact />
          </div>
        </Card>
      </div>

      <Card title="History"><AuditTrail rows={trail} /></Card>
    </div>
  );
}

/** Form values sent to the browser: pay is left out entirely for users who may not see it. */
function formInitial(e: NonNullable<Awaited<ReturnType<typeof getEmployee>>>, withPay: boolean) {
  const { dailyRate, tripRate, otHourlyRate, isMinimumWageEarner, ...rest } = e;
  if (!withPay) return rest;
  return { ...rest, isMinimumWageEarner, dailyRate: centsInput(toCents(dailyRate) || null), tripRate: centsInput(toCents(tripRate) || null), otHourlyRate: centsInput(toCentsOrNull(otHourlyRate)) };
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}
