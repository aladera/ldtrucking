import Link from "next/link";
import { Plus, Download, Landmark } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { listCashIns } from "@/lib/server/queries/cashin";
import { sp, CASH_IN_CATEGORY_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { formatDate } from "@/lib/dates";
import { Card, PageHeader, Money, SortHeader, Pagination, EmptyState, Alert, Badge, SourceBadge, statusColor, KpiCard } from "@/components/ui";

export const metadata = { title: "Cash In" };

export default async function CashInPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const f = { q: sp(params, "q"), status: sp(params, "status"), category: sp(params, "category"), from: sp(params, "from"), to: sp(params, "to"), sort: sp(params, "sort"), dir: sp(params, "dir"), page: sp(params, "page"), deposited: sp(params, "deposited") };
  const data = await listCashIns(f);
  const t = data.totals;
  const saved = sp(params, "saved");
  const filtered = Object.entries(f).some(([k, v]) => v && !["sort", "dir", "page"].includes(k));
  return (
    <>
      <PageHeader title="Cash In / Collections" subtitle="Billings, collections received, tax withheld and their bank deposits."
        actions={<>
          <Link className="btn-secondary" href="/reports/collections"><Download className="h-4 w-4" />Collection report</Link>
          {can(user.role, "finance:write") && <Link className="btn-primary" href="/cash-in/new"><Plus className="h-4 w-4" />Record collection</Link>}
        </>} />
      {saved && <div className="mb-4"><Alert level="success">{saved === "deleted" ? "Collection deleted." : "Collection saved."}</Alert></div>}
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Collected (net)" value={t.collected} tone="in" hint={`Tax withheld: ₱${(t.tax / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`} />
        <KpiCard label="Outstanding balance" value={t.outstanding} warn={t.outstandingCount > 0} hint={`${t.outstandingCount} open billing(s)${t.unknownAmountCount ? `, ${t.unknownAmountCount} without billed amount` : ""}`} />
        <KpiCard label="Collected, not yet deposited" value={t.undeposited} warn={t.undeposited > 0} hint="Not in the bank balance until deposited" href="/cash-in?deposited=no" />
        <KpiCard label="Excluded from totals" value={null} hint={`${t.excludedCount} record(s) under review`} />
      </div>

      <form className="card no-print mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" method="get">
        <input name="q" defaultValue={f.q} placeholder="Search client, period, check no…" className="input lg:col-span-2" aria-label="Search" />
        <select name="status" defaultValue={f.status ?? ""} className="input" aria-label="Status">
          <option value="">All statuses</option>{["Pending", "Partially Collected", "Collected", "Overdue"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select name="category" defaultValue={f.category ?? ""} className="input" aria-label="Category">
          <option value="">All categories</option>{Object.entries(CASH_IN_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input type="date" name="from" defaultValue={f.from} className="input" aria-label="From" />
        <input type="date" name="to" defaultValue={f.to} className="input" aria-label="To" />
        <select name="deposited" defaultValue={f.deposited ?? ""} className="input" aria-label="Deposit status">
          <option value="">Deposited or not</option><option value="yes">Deposited to bank</option><option value="no">Not yet deposited</option>
        </select>
        <div className="flex gap-2 lg:col-span-5 lg:justify-end"><button className="btn-primary">Apply filters</button>{filtered && <Link href="/cash-in" className="btn-ghost">Clear</Link>}</div>
      </form>

      <Card bodyClass="">
        {data.rows.length === 0 ? <EmptyState title="No collections found" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr>
              <SortHeader label="Date" field="date" base="/cash-in" params={params} />
              <SortHeader label="Billing period" field="period" base="/cash-in" params={params} />
              <SortHeader label="Client" field="client" base="/cash-in" params={params} defaultDir="asc" />
              <th className="text-right">Billed</th>
              <SortHeader label="Net received" field="amount" base="/cash-in" params={params} className="text-right" />
              <th className="text-right">Tax</th>
              <th className="text-right">Balance</th>
              <th>Status</th>
              <th>Bank deposit</th>
            </tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} className={r.excluded ? "opacity-60" : ""}>
                <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                <td className="whitespace-nowrap"><Link href={`/cash-in/${r.id}`} className="font-medium hover:text-brand-700 hover:underline">{r.billingPeriod ?? "(no period)"}</Link><div className="text-xs text-slate-500">{CASH_IN_CATEGORY_LABELS[r.category]}</div></td>
                <td>{r.client}</td>
                <td className="num"><Money value={r.billedAmount} /></td>
                <td className="num"><Money value={r.netAmount || null} tone="in" /></td>
                <td className="num"><Money value={r.taxAmount || null} /></td>
                <td className="num"><Money value={r.status === "Collected" ? null : r.balance} /></td>
                <td className="whitespace-nowrap">{r.excluded ? <Badge color="gray" title={r.excludedReason ?? ""}>Excluded</Badge> : <Badge color={statusColor(r.status)}>{r.status}</Badge>} <SourceBadge source={r.source} /></td>
                <td className="whitespace-nowrap text-xs">{r.depositId ? <span className="inline-flex items-center gap-1 text-income-700"><Landmark className="h-3.5 w-3.5" />{formatDate(r.depositDate)}</span> : r.beforeLedger ? <span className="text-slate-400" title="Received before the bank ledger's beginning balance date">Before ledger</span> : r.netAmount > 0 && !r.excluded ? <span className="text-amber-700">Not deposited</span> : "—"}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        <Pagination page={data.page} pages={data.pages} total={data.total} base="/cash-in" params={params} />
      </Card>
    </>
  );
}
