import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/server/auth";
import { readStoredFile } from "@/lib/server/storage";
import { can } from "@/lib/permissions";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const [a] = await db.select().from(schema.attachments).where(eq(schema.attachments.id, id));
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Employee documents (IDs, licenses, clearances) are limited to users who can see employee records.
  if (a.entityType === "employee" && !can(user.role, "employees")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Remittance receipts belong to payroll.
  if (a.entityType === "remittance" && !can(user.role, "payroll")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const buf = await readStoredFile(a.storageKey);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": a.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(a.fileName)}"`,
      "Cache-Control": "private, max-age=300",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
