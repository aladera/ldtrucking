import Link from "next/link";
import { Pencil, Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { odometerData, fuelWithoutOdometer } from "@/lib/server/queries/ledgers";
import { getSettings } from "@/lib/server/settings";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { formatDate, todayISO } from "@/lib/dates";
import { Card, PageHeader, Badge, statusColor, Alert, EmptyState, SourceBadge, Money } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { DeleteButton } from "@/components/client";
import { saveOdometerAction, deleteOdometerAction } from "../vat/actions";
import { odometerFields } from "../vat/fields";

export const metadata = { title: "Odometer Log" };

export default async function OdometerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const editable = can(user.role, "finance:write");
  const [vehicles, missingFuel, s] = await Promise.all([odometerData(), fuelWithoutOdometer(), getSettings()]);
  const flagged = vehicles.reduce((a, v) => a + v.summary.flagged, 0);
  return (
    <>
      <PageHeader title="Vehicle Odometer Log" subtitle={`Km since previous reading, with checks for negative readings and jumps over ${s.odometerLargeJumpKm.toLocaleString()} km`}
        actions={<Link className="btn-secondary" href="/reports/odometer"><Download className="h-4 w-4" />Mileage report</Link>} />
      {sp(params, "saved") && <div className="mb-4"><Alert level="success">Reading saved.</Alert></div>}
      {flagged > 0 && <div className="mb-4"><Alert level="warning">{flagged} reading(s) need checking against the fuel receipt.</Alert></div>}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {vehicles.map((v) => (
          <a key={v.vehicle} href={`#${v.vehicle}`} className="card block p-4 hover:border-brand-500/50">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{v.vehicle} mileage summary</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{v.summary.latestReading?.toLocaleString() ?? "—"} <span className="text-sm font-normal text-slate-500">km</span></p>
            <dl className="mt-2 grid grid-cols-2 gap-1 text-xs text-slate-600">
              <dt>Latest reading</dt><dd className="text-right">{formatDate(v.summary.latestDate)}</dd>
              <dt>Km logged (valid)</dt><dd className="text-right tabular-nums">{v.summary.totalKm.toLocaleString()}</dd>
              <dt>Avg km / day</dt><dd className="text-right tabular-nums">{v.summary.avgKmPerDay}</dd>
              <dt>Readings</dt><dd className="text-right">{v.summary.readings}</dd>
              <dt>Flagged / missing</dt><dd className="text-right">{v.summary.flagged ? <span className="font-semibold text-amber-700">{v.summary.flagged}</span> : 0} / {v.summary.missing}</dd>
            </dl>
          </a>
        ))}
      </div>

      {editable && (
        <details id="add" open={sp(params, "add") === "1"} className="card mb-6 scroll-mt-20 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add odometer reading</summary>
          <div className="mt-4"><SimpleForm action={saveOdometerAction} fields={odometerFields} initial={{ date: todayISO() }} submitLabel="Add reading" /></div>
        </details>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        {vehicles.map((v) => (
          <Card key={v.vehicle} title={<span id={v.vehicle}>{v.vehicle} — mileage history</span>} bodyClass="">
            {v.rows.length === 0 ? <EmptyState title="No readings" /> : (
              <div className="table-wrap"><table className="tbl text-xs">
                <thead><tr><th>Date</th><th className="text-right">Reading (km)</th><th className="text-right">Km since prev.</th><th>Data check</th><th></th></tr></thead>
                <tbody>{[...v.rows].reverse().map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                    <td className="num">{r.reading?.toLocaleString() ?? "—"}</td>
                    <td className="num">{r.kmSincePrevious?.toLocaleString() ?? ""}</td>
                    <td><Badge color={statusColor(r.status)}>{r.status.replace("OK - first reading", "First reading")}</Badge> <SourceBadge source={r.source} />{r.notes && <div className="mt-0.5 text-slate-400">{r.notes}</div>}</td>
                    <td className="whitespace-nowrap">{editable && <><Link className="btn-ghost btn-sm" href={`/odometer/${r.id}`} aria-label="Edit"><Pencil className="h-3 w-3" /></Link><DeleteButton action={deleteOdometerAction} id={r.id} label="" confirmText="Delete?" /></>}</td>
                  </tr>))}
                </tbody>
              </table></div>
            )}
          </Card>
        ))}
      </div>

      <Card title={`Fuel-ups with no odometer reading (${missingFuel.length})`} className="mt-6" bodyClass="">
        {missingFuel.length === 0 ? <EmptyState title="No missing readings" /> : (
          <div className="table-wrap"><table className="tbl text-sm">
            <thead><tr><th>Date</th><th>Vehicle</th><th>Expense</th><th className="text-right">Amount</th></tr></thead>
            <tbody>{missingFuel.map((m, i) => <tr key={i}><td>{formatDate(m.date)}</td><td>{m.vehicle}</td><td>{m.description}</td><td className="num"><Money value={m.amount} /></td></tr>)}</tbody>
          </table></div>
        )}
        <p className="px-4 py-2 text-xs text-slate-500">Fuel expenses since each van&apos;s first logged reading that have no odometer value — the reading was probably not noted at the pump.</p>
      </Card>
    </>
  );
}
