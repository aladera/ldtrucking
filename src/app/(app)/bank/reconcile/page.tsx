import Link from "next/link";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getBankAccount, reconciliation } from "@/lib/server/queries/ledgers";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, todayISO } from "@/lib/dates";
import { peso } from "@/lib/money";
import { Card, PageHeader, Money, EmptyState, Badge, Alert } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton, ActionButton } from "@/components/client";
import { saveStatementAction, deleteStatementAction, toggleClearedAction } from "../actions";

export const metadata = { title: "Bank reconciliation" };

export default async function ReconcilePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const acct = await getBankAccount(sp(params, "account"));
  if (!acct) return <Card><EmptyState title="No bank account set up" /></Card>;
  const r = (await reconciliation(acct.id))!;
  return (
    <>
      <PageHeader title="Bank reconciliation" subtitle={`${acct.name} — compare the recorded ledger with the actual bank statement.`} actions={<Link href={`/bank?account=${acct.id}`} className="btn-secondary">Back to ledger</Link>} />
      {sp(params, "saved") && <div className="mb-4"><Alert level="success">Statement balance saved.</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Statement balances vs. system balance" className="lg:col-span-2" bodyClass="">
          {r.points.length === 0 ? <EmptyState title="No statement balances entered">Enter the ending balance from a bank statement to compare it with the ledger.</EmptyState> : (
            <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Statement date</th><th className="text-right">Bank statement</th><th className="text-right">Ledger balance</th><th className="text-right">Variance</th><th className="text-right">Cleared-only balance</th><th></th></tr></thead>
              <tbody>{r.points.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.date)}{p.notes && <div className="text-xs text-slate-500">{p.notes}</div>}</td>
                  <td className="num"><Money value={p.statement} /></td>
                  <td className="num"><Money value={p.system} /></td>
                  <td className="num">{p.variance === 0 ? <Badge color="green">Reconciled</Badge> : <span className="font-semibold text-out">{peso(p.variance)}</span>}</td>
                  <td className="num"><Money value={p.cleared} /> {p.clearedVariance !== 0 && <div className="text-xs text-slate-500">diff {peso(p.clearedVariance)}</div>}</td>
                  <td className="text-right">{editable && <DeleteButton action={deleteStatementAction} id={p.id} label="" confirmText="Remove?" />}</td>
                </tr>))}
              </tbody>
            </table></div>
          )}
        </Card>
        {editable && (
          <Card title="Enter a statement balance">
            <SimpleForm action={saveStatementAction} hidden={{ bankAccountId: acct.id }} columns={1} compact submitLabel="Save balance" initial={{ date: todayISO() }}
              fields={[
                { name: "date", label: "Statement date", type: "date", required: true },
                { name: "balance", label: "Ending balance per bank", type: "money", required: true },
                { name: "notes", label: "Notes", max: 500 },
              ]} />
          </Card>
        )}
        <Card title={`Uncleared transactions (${r.uncleared.length})`} className="lg:col-span-3" bodyClass="">
          {r.uncleared.length === 0 ? <EmptyState title="Everything is cleared" /> : (
            <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Date</th><th>Description</th><th className="text-right">OUT</th><th className="text-right">IN</th><th></th></tr></thead>
              <tbody>{r.uncleared.map((t) => (
                <tr key={t.id}>
                  <td>{formatDate(t.date)}</td><td>{t.description}</td>
                  <td className="num"><Money value={t.cashOut || null} tone="out" /></td><td className="num"><Money value={t.cashIn || null} tone="in" /></td>
                  <td className="text-right">{editable && <ActionButton action={toggleClearedAction} args={[t.id, "1"]} className="btn-secondary btn-sm">Mark cleared</ActionButton>}</td>
                </tr>))}
              </tbody>
            </table></div>
          )}
        </Card>
      </div>
      <p className="mt-3 text-xs text-slate-500">Ledger balance = beginning balance + all rows up to the statement date. Cleared-only balance counts only transactions ticked as cleared (by {formatDate(todayISO())}).</p>
    </>
  );
}
