import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { Card, Badge, Alert } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveUserAction } from "../actions";
import { userFields } from "./fields";

const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requirePage("admin");
  const { saved } = await searchParams;
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.name));
  return (
    <div className="space-y-6">
      {saved && <Alert level="success">User saved.</Alert>}
      <Card title="Users" bodyClass="">
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}><td className="font-medium">{u.name}</td><td>{u.email}</td><td>{ROLE_LABELS[u.role]}</td>
              <td>{u.active ? <Badge color="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
              <td className="text-xs text-slate-500">{u.lastLoginAt ? fmt.format(u.lastLoginAt) : "Never"}</td>
              <td><Link href={`/settings/users/${u.id}`} className="btn-ghost btn-sm">Edit</Link></td></tr>))}
          </tbody>
        </table></div>
      </Card>
      <Card title="Add user">
        <SimpleForm action={saveUserAction} fields={userFields(true)} initial={{ role: "VIEWER", active: true }} submitLabel="Create user" />
      </Card>
      <Card title="What each role can do">
        <ul className="space-y-1 text-sm text-slate-600">
          <li><strong>Administrator</strong> — everything, including users, categories, settings, Excel import and demo data.</li>
          <li><strong>Finance / Accounting</strong> — add, edit and delete expenses, collections, bank transactions, budgets, VAT, fees and odometer readings; all reports.</li>
          <li><strong>Expense Encoder</strong> — add new expenses (with receipts); view collections, bank transactions, budgets, VAT, fees and odometer readings; all financial reports. Cannot edit or delete records, and cannot see payroll or employee records.</li>
          <li><strong>Management / Viewer</strong> — view dashboards, summaries and reports; cannot change financial records.</li>
        </ul>
      </Card>
    </div>
  );
}
