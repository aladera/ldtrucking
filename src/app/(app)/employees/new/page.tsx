import { PageHeader, Card } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { saveEmployeeProfileAction } from "../actions";
import { employeeFields } from "../fields";

export const metadata = { title: "Add employee" };

export default async function NewEmployeePage() {
  const user = await requirePage("employees");
  const withPay = can(user.role, "payroll");
  return (
    <>
      <PageHeader title="Add employee" subtitle={<>Only the name, position and vehicle are required — you can fill in the rest later.{withPay && " Enter the daily or trip rate so the employee is included in pay runs."}</>} />
      <Card>
        <SimpleForm action={saveEmployeeProfileAction} hidden={withPay ? { _pay: "1" } : undefined} fields={employeeFields(withPay)} initial={{ active: true, position: "Driver", vehicle: "SHARED", employmentType: "Regular" }} submitLabel="Add employee" cancelHref="/employees" />
      </Card>
    </>
  );
}
