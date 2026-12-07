import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePage } from "@/lib/server/auth";
import { todayISO } from "@/lib/dates";
import { Card, Badge } from "@/components/ui";
import { UploadForm } from "./UploadForm";

const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export default async function ImportPage() {
  await requirePage("import");
  const batches = await db.select({ id: schema.importBatches.id, fileName: schema.importBatches.fileName, status: schema.importBatches.status, createdAt: schema.importBatches.createdAt, summary: schema.importBatches.summary })
    .from(schema.importBatches).orderBy(desc(schema.importBatches.createdAt)).limit(30);
  return (
    <div className="space-y-6">
      <Card title="Import the Excel workbook">
        <p className="mb-4 text-sm text-slate-600">Upload <strong>TruckingDashboard.xlsx</strong> (or a workbook with the same sheets). Columns are matched by their headers, every row is validated,
          duplicates already in the system are detected, and formula cells (totals, running balances, summary sheets) are never imported as transactions.</p>
        <UploadForm defaultYear={Number(todayISO().slice(0, 4))} />
      </Card>
      <Card title="Import history" bodyClass="">
        {batches.length === 0 ? <p className="p-4 text-sm text-slate-500">No imports yet.</p> : (
          <table className="tbl"><thead><tr><th>Uploaded</th><th>File</th><th>Status</th><th>Records</th><th></th></tr></thead>
            <tbody>{batches.map((b) => {
              const counts = (b.summary as { counts?: Record<string, number> } | null)?.counts;
              return (
                <tr key={b.id}><td className="text-xs">{fmt.format(b.createdAt)}</td><td>{b.fileName}</td>
                  <td><Badge color={b.status === "COMMITTED" ? "green" : b.status === "PREVIEW" ? "amber" : "gray"}>{b.status.replace("_", " ")}</Badge></td>
                  <td className="text-xs">{counts ? Object.values(counts).reduce((a, n) => a + n, 0) : "—"}</td>
                  <td><Link className="btn-ghost btn-sm" href={`/settings/import/${b.id}`}>Open</Link></td></tr>
              );
            })}</tbody></table>
        )}
      </Card>
    </div>
  );
}
