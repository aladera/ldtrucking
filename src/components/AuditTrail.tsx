import { Badge } from "./ui";

const fmt = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export function AuditTrail({ rows }: { rows: { id: string; createdAt: Date; userName: string | null; action: string; summary: string | null }[] }) {
  if (!rows.length) return <p className="text-sm text-slate-500">No history recorded.</p>;
  return (
    <ol className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline gap-2">
          <span className="w-40 shrink-0 text-xs text-slate-500">{fmt.format(r.createdAt)}</span>
          <Badge color={r.action === "DELETE" ? "red" : r.action === "CREATE" ? "green" : r.action === "IMPORT" ? "blue" : "gray"}>{r.action}</Badge>
          <span className="font-medium">{r.userName ?? "System"}</span>
          <span className="text-slate-600">{r.summary}</span>
        </li>
      ))}
    </ol>
  );
}
