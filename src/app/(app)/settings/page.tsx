import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { getSettings } from "@/lib/server/settings";
import { Card } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveSettingsAction } from "./actions";
import { DataViewControls } from "./DataViewControls";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requirePage();
  const s = await getSettings();
  const admin = can(user.role, "admin");
  const demo = await db.execute<{ n: number }>(sql`select (select count(*) from expenses where source='DEMO') + (select count(*) from cash_ins where source='DEMO') + (select count(*) from bank_transactions where source='DEMO') + (select count(*) from budget_entries where source='DEMO') as n`);
  return (
    <div className="space-y-6">
      <Card title="Your account">
        <p className="text-sm">{user.name} · {user.email} · <strong>{ROLE_LABELS[user.role]}</strong></p>
      </Card>
      {admin ? (
        <>
          <Card title="System settings">
            <SimpleForm action={saveSettingsAction} submitLabel="Save settings" initial={{ companyName: s.companyName, defaultClient: s.defaultClient, collectionTermDays: String(s.collectionTermDays), unusualMultiplier: String(s.unusualMultiplier), odometerLargeJumpKm: String(s.odometerLargeJumpKm), vatReminderDays: String(s.vatReminderDays) }}
              fields={[
                { name: "companyName", label: "Company name", required: true },
                { name: "defaultClient", label: "Default client for collections", hint: "Pre-filled on new collections and used by the importer" },
                { name: "collectionTermDays", label: "Collection term (days after period end)", type: "number", required: true, hint: "A billing becomes Overdue after this" },
                { name: "unusualMultiplier", label: "Unusual expense threshold (× category median)", type: "number", required: true },
                { name: "odometerLargeJumpKm", label: "Odometer jump to flag (km)", type: "number", required: true },
                { name: "vatReminderDays", label: "VAT reminder (days before due)", type: "number", required: true },
              ]} />
          </Card>
          <Card title="Demo data">
            <DataViewControls view={s.dataView} demoCount={Number(demo.rows[0]?.n ?? 0)} />
          </Card>
          <Card title="Backup">
            <div className="space-y-2 text-sm">
              <p>Download a complete copy of every table (one sheet per table) as an Excel workbook.</p>
              <a href="/api/backup" className="btn-secondary">Download full backup (.xlsx)</a>
              <p className="text-xs text-slate-500">For full database backups use <code className="rounded bg-slate-100 px-1">npm run db:backup</code> (pg_dump) on the server, or Supabase&apos;s automatic daily backups / point-in-time recovery.</p>
            </div>
          </Card>
        </>
      ) : <Card><p className="text-sm text-slate-600">Only administrators can change system settings.</p></Card>}
    </div>
  );
}
