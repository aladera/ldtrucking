import Link from "next/link";
import { FileBarChart } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { REPORTS } from "@/lib/server/reports";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Reports" };

export default async function ReportsIndex() {
  const user = await requirePage();
  const visible = REPORTS.filter((r) => can(user.role, r.permission ?? "view"));
  const groups = [...new Set(visible.map((r) => r.group))];
  return (
    <>
      <PageHeader title="Reports" subtitle="Every report can be filtered, searched, printed, and exported to Excel or PDF." />
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g}>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.filter((r) => r.group === g).map((r) => (
                <Link key={r.slug} href={`/reports/${r.slug}`} className="card flex gap-3 p-4 transition hover:border-brand-500/50 hover:shadow">
                  <FileBarChart className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                  <div><p className="font-medium text-slate-800">{r.title}</p><p className="text-sm text-slate-500">{r.description}</p></div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
