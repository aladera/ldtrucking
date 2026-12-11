import Link from "next/link";
import { PageHeader, Card } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveEmployeeProfileAction } from "../actions";
import { profileFields } from "../fields";

export const metadata = { title: "Add employee" };

export default function NewEmployeePage() {
  return (
    <>
      <PageHeader title="Add employee" subtitle={<>Only the name, position and vehicle are required — you can fill in the rest later. Pay rates are set under <Link href="/payroll/employees" className="text-brand-700 underline">Payroll → Pay rates</Link>.</>} />
      <Card>
        <SimpleForm action={saveEmployeeProfileAction} fields={profileFields} initial={{ active: true, position: "Driver", vehicle: "SHARED", employmentType: "Regular" }} submitLabel="Add employee" cancelHref="/employees" />
      </Card>
    </>
  );
}
