import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { vehicleDetail, isTruck, TRUCKS } from "@/lib/server/queries/vehicles";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { resolveRange, formatDate, formatMonth } from "@/lib/dates";
import { Card, Badge, EmptyState, Money } from "@/components/ui";
import { DateRangeFilter } from "@/components/client";
import { fmtKm, fmtL, fmtKml, fmtPesoKm, SourceLink } from "../parts";

export const metadata = { title: "Vehicle" };

export default async function VehiclePage({ params, searchParams }: { params: Promise<{ vehicle: string }>; searchParams: Promise<SearchParams> }) {
  await requirePage();
  const { vehicle } = await params;
  const q = await searchParams;
  if (!isTruck(vehicle)) notFound();
  const range = resolveRange(sp(q, "range") ?? "month", sp(q, "from"), sp(q, "to"));
  const d = await vehicleDetail(vehicle, range.from, range.to);
  const qs = new URLSearchParams({ range: range.preset, from: range.from, to: range.to }).toString();
  const maxKml = Math.max(...d.months.map((m) => m.kmPerLiter ?? 0), 0.01);
  const checks = d.rows.filter((r) => r.status.startsWith("CHECK"));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/vehicles?${qs}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />All vehicles</Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Truck {vehicle}</h1>
          <p className="text-sm text-slate-500">{range.preset === "custom" ? "" : `${range.label} · `}{formatDate(range.from)} – {formatDate(range.to)} · readings come from fuel expenses and manual entries</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Truck" className="flex gap-1">
            {TRUCKS.map((t) => <Link key={t} href={`/vehicles/${t}?${qs}`} aria-current={t === vehicle ? "page" : undefined} className={t === vehicle ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{t}</Link>)}
          </nav>
          <DateRangeFilter defaultPreset="month" />
        </div>
      </div>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Current odometer" value={d.latest?.reading != null ? fmtKm(d.latest.reading) : "—"} />
        <Stat label="Distance" value={fmtKm(d.stats.distanceKm)} />
        <Stat label="Fuel consumed" value={fmtL(d.stats.liters)} />
        <Stat label="Average efficiency" value={fmtKml(d.stats.kmPerLiter)} badge={d.trend.flagged ? <Badge color="amber">Check</Badge> : null} />
        <Stat label="Fuel cost per km" value={d.stats.costPerKm !== null ? fmtPesoKm(d.stats.costPerKm) : "—"} />
      </section>
      {d.trend.changePct !== null && (
        <p className={"-mt-3 text-sm " + (d.trend.flagged ? "font-medium text-amber-800" : "text-slate-500")}>
          Efficiency vs. previous 3 months ({fmtKml(d.trend.baseline)}): {d.trend.changePct >= 0 ? "+" : "−"}{Math.abs(d.trend.changePct).toFixed(0)}%
          {d.trend.flagged && ` — a drop of ${d.dropPct}% or more; check tires, engine or the fuel records.`}
        </p>
      )}

      <Card title="Fuel efficiency by month (km/L)" actions={<span className="text-xs text-slate-500">km ÷ liters of fuel-ups with an odometer reading</span>}>
        <div role="img" aria-label={`km per liter by month: ${d.months.map((m) => `${formatMonth(m.month)} ${m.kmPerLiter?.toFixed(2) ?? "no data"}`).join(", ")}`}
          className="grid h-40 grid-cols-6 items-end gap-4 border-b border-slate-200">
          {d.months.map((m, i) => (
            <div key={m.month} className="flex h-full flex-col items-center justify-end gap-1">
              <span className="text-xs font-semibold">{m.kmPerLiter?.toFixed(2) ?? "—"}</span>
              <div className={"w-3/5 max-w-14 rounded-t-md " + (i === d.months.length - 1 ? "bg-brand-600" : "bg-brand-100")} style={{ height: `${m.kmPerLiter ? Math.max(4, (m.kmPerLiter / maxKml) * 85) : 0}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-6 gap-4">{d.months.map((m) => <span key={m.month} className="text-center text-xs text-slate-500">{formatMonth(m.month).replace(/ \d{4}$/, "")}</span>)}</div>
      </Card>

      <Card title={`Odometer log — ${vehicle}`} actions={<span className="text-xs text-slate-500">Distance = this reading − previous reading</span>} bodyClass="">
        {d.rows.length === 0 ? <EmptyState title="No readings in this period" /> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Date</th><th className="text-right">Odometer</th><th className="text-right">Distance</th><th className="text-right">Liters</th><th className="text-right">Fuel cost</th><th className="text-right">km/L</th><th>Source</th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} className={r.status.startsWith("CHECK") ? "bg-amber-50" : undefined}>
                <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                <td className="num">{r.reading?.toLocaleString() ?? "—"}</td>
                <td className="num">{r.status === "OK" && r.km !== null ? fmtKm(r.km) : r.status.startsWith("CHECK") ? <Badge color="amber">check</Badge> : "—"}</td>
                <td className="num">{r.expense?.liters != null ? r.expense.liters.toFixed(1) : "—"}</td>
                <td className="num">{r.expense ? <Money value={r.expense.amount} /> : "—"}</td>
                <td className="num font-semibold">{r.kmPerLiter !== null ? r.kmPerLiter.toFixed(2) : "—"}</td>
                <td><SourceLink r={r} /></td>
              </tr>))}
            </tbody>
            <tfoot><tr className="font-semibold"><td>Total</td><td></td><td className="num">{fmtKm(d.stats.distanceKm)}</td><td className="num">{fmtL(d.stats.liters)}</td><td className="num"><Money value={d.stats.fuelCost} /></td><td className="num">{d.stats.kmPerLiter?.toFixed(2) ?? "—"}</td><td></td></tr></tfoot>
          </table></div>
        )}
        {checks.length > 0 && <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">{checks.length} reading(s) need checking (lower than before, or an unusually large jump) and are left out of the totals. <Link href="/odometer" className="underline">Fix in the odometer log</Link></p>}
        {d.missing.length > 0 && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{d.missing.length} fuel expense(s) in this period have no odometer reading. <Link href={`/expenses?vehicle=${vehicle}&fuelNoOdo=1`} className="text-brand-700 underline">Add the readings</Link></p>}
      </Card>
    </div>
  );
}

function Stat({ label, value, badge }: { label: string; value: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <p className="flex items-center justify-between text-xs font-medium text-slate-500">{label}{badge}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</p>
    </div>
  );
}
