import Link from "next/link";
import { ArrowUp, ArrowDown, CheckCircle2, Circle, Pencil, Scale, Download, Settings2 } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { bankLedger, getBankAccount } from "@/lib/server/queries/ledgers";
import { listBankAccounts } from "@/lib/server/queries/cashin";
import { depositableCollections } from "@/lib/server/queries/bank-helpers";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, todayISO } from "@/lib/dates";
import { Card, PageHeader, Money, Alert, Badge, EmptyState, KpiCard, SourceBadge } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton, ActionButton } from "@/components/client";
import { saveBankTxAction, deleteBankTxAction, moveBankTxAction, toggleClearedAction } from "./actions";
import { bankTxFields } from "./fields";
import clsx from "clsx";

export const metadata = { title: "Bank Cash Flow" };

export default async function BankPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const accounts = await listBankAccounts();
  const acct = await getBankAccount(sp(params, "account"));
  if (!acct) {
    return (
      <>
        <PageHeader title="Bank Cash Flow" />
        <Card><EmptyState title="No bank account yet">{editable ? <Link className="btn-primary mt-3" href="/bank/account">Set up a bank account and beginning balance</Link> : "An administrator or finance user needs to set up the bank account."}</EmptyState></Card>
      </>
    );
  }
  const [l, collections] = await Promise.all([bankLedger(acct.id), depositableCollections()]);
  if (!l) return null;
  const q = (sp(params, "q") ?? "").toLowerCase();
  const rows = [...l.ledger].reverse().filter((r) => !q || r.description.toLowerCase().includes(q) || (r.referenceNo ?? "").toLowerCase().includes(q));
  const saved = sp(params, "saved");
  const highlight = sp(params, "highlight");

  return (
    <>
      <PageHeader title="Bank Cash Flow" subtitle="The actual bank ledger. Running balance = previous balance + credits − debits; rows marked “No” are excluded."
        actions={<>
          {accounts.length > 1 && (
            <form method="get" className="flex items-center gap-2"><select name="account" defaultValue={acct.id} className="input w-auto" aria-label="Bank account">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="btn-secondary">Go</button></form>
          )}
          <Link className="btn-secondary" href={`/bank/reconcile?account=${acct.id}`}><Scale className="h-4 w-4" />Reconcile</Link>
          <Link className="btn-secondary" href="/reports/bank"><Download className="h-4 w-4" />Report</Link>
          {editable && <Link className="btn-ghost" href={`/bank/account?id=${acct.id}`}><Settings2 className="h-4 w-4" />Account</Link>}
        </>} />
      {saved && <div className="mb-4"><Alert level="success">{saved === "account" ? "Bank account saved — balances recalculated." : "Bank transaction saved — balances recalculated."}</Alert></div>}
      {l.current < 0 && <div className="mb-4"><Alert level="danger">The running bank balance is negative.</Alert></div>}

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Beginning balance" value={l.opening} hint={`as of ${formatDate(acct.openingDate)}`} />
        <KpiCard label="Total credits (IN)" value={l.totalIn} tone="in" />
        <KpiCard label="Total debits (OUT)" value={l.totalOut} tone="out" />
        <KpiCard label="Current balance" value={l.current} warn={l.current < 0} hint={acct.name} />
      </div>

      {editable && (
        <details className="card mb-4 p-4" open={l.ledger.length === 0}>
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add bank transaction</summary>
          <div className="mt-4">
            <SimpleForm action={saveBankTxAction} fields={bankTxFields(accounts, collections)} initial={{ bankAccountId: acct.id, date: todayISO(), affectsBalance: "yes" }} submitLabel="Add transaction" />
          </div>
        </details>
      )}

      <Card bodyClass="" title={`Ledger · ${acct.name}`} actions={
        <form method="get" className="no-print flex gap-2"><input type="hidden" name="account" value={acct.id} /><input name="q" defaultValue={q} placeholder="Search…" className="input w-40" aria-label="Search ledger" /></form>}>
        {rows.length === 0 ? <EmptyState title="No transactions yet" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Date</th><th>Description</th><th className="text-right">Check amt</th><th className="text-right">OUT</th><th className="text-right">IN</th><th>Affects?</th><th className="text-right">Running balance</th><th>Cleared</th><th className="no-print"></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={clsx(!r.affectsBalance && "bg-slate-50 text-slate-500", highlight === r.id && "bg-amber-50")}>
                  <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                  <td>
                    <span className="font-medium">{r.description}</span> <SourceBadge source={r.source} />
                    {r.cashInId && <div className="text-xs text-income-700"><Link href={`/cash-in/${r.cashInId}`} className="hover:underline">Deposit of collection {r.linkedPeriod ?? ""}</Link></div>}
                    {(r.referenceNo || r.remarks) && <div className="text-xs text-slate-500">{[r.referenceNo, r.remarks].filter(Boolean).join(" · ")}</div>}
                  </td>
                  <td className="num"><Money value={r.checkAmount} /></td>
                  <td className="num"><Money value={r.cashOut || null} tone="out" /></td>
                  <td className="num"><Money value={r.cashIn || null} tone="in" /></td>
                  <td>{r.affectsBalance ? <Badge color="gray">Yes</Badge> : <Badge color="amber" title="Excluded from the running balance">No</Badge>}</td>
                  <td className={clsx("num font-semibold", r.balance < 0 && "text-out")}><Money value={r.balance} /></td>
                  <td>{editable ? (
                    <ActionButton action={toggleClearedAction} args={[r.id, r.cleared ? "0" : "1"]} title={r.cleared ? "Cleared — click to unmark" : "Mark as cleared on statement"}>
                      {r.cleared ? <CheckCircle2 className="h-4 w-4 text-income-600" /> : <Circle className="h-4 w-4 text-slate-300" />}
                    </ActionButton>) : r.cleared ? <CheckCircle2 className="h-4 w-4 text-income-600" /> : null}</td>
                  <td className="no-print whitespace-nowrap text-right">
                    {editable && <span className="inline-flex items-center">
                      <ActionButton action={moveBankTxAction} args={[r.id, "up"]} title="Move earlier within the day"><ArrowUp className="h-3.5 w-3.5" /></ActionButton>
                      <ActionButton action={moveBankTxAction} args={[r.id, "down"]} title="Move later within the day"><ArrowDown className="h-3.5 w-3.5" /></ActionButton>
                      <Link href={`/bank/${r.id}`} className="btn-ghost btn-sm" aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Link>
                      <DeleteButton action={deleteBankTxAction} id={r.id} label="" confirmText="Delete?" />
                    </span>}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50"><td>{formatDate(acct.openingDate)}</td><td colSpan={5} className="font-medium">Beginning balance</td><td className="num font-semibold"><Money value={l.opening} /></td><td colSpan={2}></td></tr>
            </tbody>
          </table></div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">Newest first. Editing or deleting any row recalculates every balance after it. Billing collections reach this ledger only through a recorded deposit.</p>
    </>
  );
}
