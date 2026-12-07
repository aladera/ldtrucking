import { requirePage } from "@/lib/server/auth";
import { listAudit } from "@/lib/server/queries/audit";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { Card, Badge, Pagination } from "@/components/ui";

const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Manila" });
const ENTITIES = ["expense", "cash_in", "bank_tx", "bank_account", "bank_statement", "budget", "vat", "accounting_fee", "odometer", "user", "category", "settings", "import", "report"];

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePage("admin");
  const params = await searchParams;
  const f = { q: sp(params, "q"), entity: sp(params, "entity"), action: sp(params, "action"), page: sp(params, "page") };
  const d = await listAudit(f);
  return (
    <Card title="Audit trail — who created, changed or deleted what, and when" bodyClass="">
      <form method="get" className="no-print flex flex-wrap gap-2 p-4">
        <input name="q" defaultValue={f.q} placeholder="Search user or description…" className="input w-64" aria-label="Search" />
        <select name="entity" defaultValue={f.entity ?? ""} className="input w-auto" aria-label="Record type"><option value="">All record types</option>{ENTITIES.map((e) => <option key={e} value={e}>{e.replace("_", " ")}</option>)}</select>
        <select name="action" defaultValue={f.action ?? ""} className="input w-auto" aria-label="Action"><option value="">All actions</option>{["CREATE", "UPDATE", "DELETE", "IMPORT", "ROLLBACK", "UPLOAD", "EXPORT", "SETTINGS", "LOGIN"].map((a) => <option key={a}>{a}</option>)}</select>
        <button className="btn-primary">Filter</button>
      </form>
      <div className="table-wrap"><table className="tbl text-sm">
        <thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
        <tbody>{d.rows.map((r) => (
          <tr key={r.id}><td className="whitespace-nowrap text-xs">{fmt.format(r.createdAt)}</td><td className="whitespace-nowrap">{r.userName ?? "System"}</td>
            <td><Badge color={r.action === "DELETE" || r.action === "ROLLBACK" ? "red" : r.action === "CREATE" ? "green" : r.action === "IMPORT" ? "blue" : "gray"}>{r.action}</Badge></td>
            <td className="whitespace-nowrap text-xs text-slate-500">{r.entity.replace("_", " ")}</td><td>{r.summary}</td></tr>))}
        </tbody>
      </table></div>
      <Pagination page={d.page} pages={d.pages} total={d.total} base="/settings/audit" params={params} />
    </Card>
  );
}
