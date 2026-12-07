import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { auditTrail } from "@/lib/server/queries/audit";
import { Card } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { AuditTrail } from "@/components/AuditTrail";
import { saveUserAction } from "../../actions";
import { userFields } from "../fields";

export default async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("admin");
  const { id } = await params;
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!u) notFound();
  return (
    <div className="space-y-6">
      <Card title={`Edit ${u.name}`}><SimpleForm action={saveUserAction} hidden={{ id }} fields={userFields(false)} initial={{ name: u.name, email: u.email, role: u.role, active: u.active }} cancelHref="/settings/users" submitLabel="Save user" /></Card>
      <Card title="Account history"><AuditTrail rows={await auditTrail("user", id)} /></Card>
    </div>
  );
}
