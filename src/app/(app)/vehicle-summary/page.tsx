import Link from "next/link";
import { Download } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { vehicleSummary } from "@/lib/server/queries/summary";
import { odometerData } from "@/lib/server/queries/ledgers";
import { sp, VEHICLE_LABELS, type SearchParams } from "@/lib/server/queries/common";
import { resolveRange, formatDate } from "@/lib/dates";
import { centsToNumber, peso } from "@/lib/money";
import { Card, PageHeader, Money } from "@/components/ui";
import { DateRangeFilter, PrintButton } from "@/components/client";
import { VehicleCompareChart } from "@/components/Charts";

export const metadata = { title: "Vehicle Summary" };

export default async function VehicleSummaryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePage();
  const params = await searchParams;
  const range = resolveRange(sp(params, "range"), sp(params, "from"), sp(params, "to"));
  const [v, odo] = await Promise.all([vehicleSummary(range.from, range.to), odometerData()]);
  const vans = v.vehicles.filter((x) => x !== "SHARED");
  const chart = v.summary.map((g) => ({ label: g.label, ...Object.fromEntries(vans.map((x) => [x, centsToNumber(g.values[v.vehicles.indexOf(x)])])) }));
  const qs = new URLSearchParams({ range: range.preset, from: range.from, to: range.to }).toString();
  return (
    <>
      <PageHeader title="Vehicle Expense Summary" subtitle={`${range.label} · ${formatDate(range.from)} – ${formatDate(range.to)}`}
        actions={<><DateRangeFilter /><PrintButton /><Link className="btn-secondary" href={`/reports/vehicles?${qs}`}><Download className="h-4 w-4" />Export</Link></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {v.vehicles.map((x, i) => {
          const km = x === "SHARED" ? null : odo.find((o) => o.vehicle === x)?.summary;
          return (
            <div key={x} className="card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{VEHICLE_LABELS[x]}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-out">{peso(v.totals[i])}</p>
              <p className="mt-1 text-xs text-slate-500">{v.grandTotal ? ((v.totals[i] / v.grandTotal) * 100).toFixed(1) : 0}% of all expenses
                {km && km.latestReading !== null && <> · odometer {km.latestReading.toLocaleString()} km</>}</p>
            </div>
          );
        })}
      </div>
      <Card title="Expense summary per vehicle" bodyClass="">
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Expense group</th>{v.vehicles.map((x) => <th key={x} className="text-right">{VEHICLE_LABELS[x]}</th>)}<th className="text-right">Total</th></tr></thead>
          <tbody>
            {v.summary.map((g) => (
              <tr key={g.label}><td className="font-medium">{g.label}</td>{g.values.map((n, i) => <td key={i} className="num"><Money value={n} /></td>)}<td className="num font-semibold"><Money value={g.values.reduce((a, b) => a + b, 0)} /></td></tr>
            ))}
            <tr className="bg-slate-50 font-semibold"><td>Total expenses per vehicle</td>{v.totals.map((n, i) => <td key={i} className="num text-out"><Money value={n} /></td>)}<td className="num text-out"><Money value={v.grandTotal} /></td></tr>
          </tbody>
        </table></div>
        <p className="px-4 py-2 text-xs text-slate-500">Salary allocation = Base Salary + Overtime + Double Trip Pay + Training Fee. Shared/Company-wide covers costs not tied to one van.</p>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Compare NFS, NEP and NIG"><div className="h-80"><VehicleCompareChart data={chart} vehicles={vans} /></div></Card>
        <Card title="By category" bodyClass="">
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Category</th>{v.vehicles.map((x) => <th key={x} className="text-right">{x === "SHARED" ? "Shared" : x}</th>)}</tr></thead>
            <tbody>{v.detail.map((d) => <tr key={d.category}><td>{d.category}</td>{d.values.map((n, i) => <td key={i} className="num">{n ? <Money value={n} /> : <span className="text-slate-300">—</span>}</td>)}</tr>)}</tbody>
          </table></div>
        </Card>
      </div>
    </>
  );
}
