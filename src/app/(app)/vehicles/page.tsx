import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { vehiclesOverview } from "@/lib/server/queries/vehicles";
import { sp, type SearchParams } from "@/lib/server/queries/common";
import { resolveRange, formatDate } from "@/lib/dates";
import { Card, PageHeader, Badge, EmptyState, Money, Alert } from "@/components/ui";
import { DateRangeFilter } from "@/components/client";
import { fmtKm, fmtL, fmtKml, fmtPesoKm, SourceLink } from "./parts";

export const metadata = { title: "Vehicles" };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePage();
  const params = await searchParams;
  const range = resolveRange(sp(params, "range") ?? "month", sp(params, "from"), sp(params, "to"));
  const d = await vehiclesOverview(range.from, range.to);
  const missing = d.trucks.reduce((a, t) => a + t.missingOdometer, 0);
  const period = range.preset === "custom" ? `${formatDate(range.from)} – ${formatDate(range.to)}` : `${range.label} (${formatDate(range.from)} – ${formatDate(range.to)})`;
  const qs = new URLSearchParams({ range: range.preset, from: range.from, to: range.to }).toString();

  return (
    <>
      <PageHeader title="Vehicles" subtitle={`Odometer, distance and fuel efficiency per truck · ${period}`}
        actions={<>
          <DateRangeFilter defaultPreset="month" />
          {can(user.role, "finance:write") && <Link className="btn-primary" href="/odometer?add=1#add"><Plus className="h-4 w-4" />Add odometer reading</Link>}
        </>} />

      {missing > 0 && <div className="mb-4"><Alert level="warning">{missing} fuel expense(s) in this period have no odometer reading, so their distance and km/L can&apos;t be counted. <Link className="font-medium underline" href="/expenses?fuelNoOdo=1">Show them</Link></Alert></div>}

      <section aria-label="Fleet totals" className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Distance travelled" value={fmtKm(d.fleet.distanceKm)} hint="3 trucks, in this period" />
        <Stat label="Fuel consumed" value={fmtL(d.fleet.liters)} hint={`from ${d.fleet.fuelUps} fuel expense(s)`} />
        <Stat label="Fuel cost" value={<Money value={d.fleet.fuelCost} />} hint={d.fleet.liters > 0 ? `avg ₱${(d.fleet.fuelCost / 100 / d.fleet.liters).toFixed(2)} / L` : "—"} />
        <Stat label="Fleet efficiency" value={fmtKml(d.fleet.kmPerLiter)} hint={d.fleet.costPerKm !== null ? `${fmtPesoKm(d.fleet.costPerKm)} per km` : "needs liters + odometer on fuel expenses"} />
      </section>

      <section aria-label="Trucks" className="mb-6 grid gap-4 lg:grid-cols-3">
        {d.trucks.map((t) => {
          const flag = t.trend.flagged;
          return (
            <Link key={t.vehicle} href={`/vehicles/${t.vehicle}?${qs}`} className="card flex flex-col gap-3 p-5 transition hover:border-brand-500/50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700">{t.vehicle}</span>
                  <span className="font-semibold text-slate-900">Truck {t.vehicle}</span>
                </div>
                {t.stats.kmPerLiter === null ? <Badge>No km/L yet</Badge> : flag ? <Badge color="amber">Check</Badge> : <Badge color="green">Normal</Badge>}
              </div>
              <div>
                <p className="text-xs text-slate-500">Current odometer</p>
                <p className="text-2xl font-semibold tabular-nums text-slate-900">{t.latest?.reading?.toLocaleString() ?? "—"} <span className="text-sm font-normal text-slate-500">km</span></p>
                <p className="text-xs text-slate-500">{t.latest ? <>Last reading {formatDate(t.latest.date)} · {t.latest.expense ? "from fuel expense" : "manual entry"}</> : "No readings yet"}</p>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-sm">
                <div><dt className="text-xs text-slate-500">Distance</dt><dd className="font-semibold">{fmtKm(t.stats.distanceKm)}</dd></div>
                <div><dt className="text-xs text-slate-500">Fuel</dt><dd className="font-semibold">{fmtL(t.stats.liters)}</dd></div>
                <div><dt className="text-xs text-slate-500">Efficiency</dt><dd className="font-semibold">{fmtKml(t.stats.kmPerLiter)}</dd></div>
                <div><dt className="text-xs text-slate-500">Fuel cost / km</dt><dd className="font-semibold">{t.stats.costPerKm !== null ? fmtPesoKm(t.stats.costPerKm) : "—"}</dd></div>
              </dl>
              <p className={"text-xs " + (flag ? "font-medium text-amber-800" : "text-slate-500")}>
                {t.trend.changePct === null ? "Not enough fuel-ups to compare with the previous 3 months."
                  : <>Efficiency vs. previous 3 months: {t.trend.changePct >= 0 ? "+" : "−"}{Math.abs(t.trend.changePct).toFixed(0)}%{flag && " — check tires, engine or fuel records"}</>}
              </p>
            </Link>
          );
        })}
      </section>

      <Card title="Recent odometer readings" actions={<Link href="/odometer" className="text-sm text-brand-700 hover:underline">Full odometer log →</Link>} bodyClass="">
        {d.recent.length === 0 ? <EmptyState title="No readings yet">Readings appear here when a Fuel expense is saved with an odometer reading, or when you add one by hand.</EmptyState> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Date</th><th>Truck</th><th className="text-right">Odometer</th><th className="text-right">Distance</th><th className="text-right">Liters</th><th className="text-right">km/L</th><th>Source</th></tr></thead>
            <tbody>{d.recent.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{formatDate(r.date)}</td>
                <td className="font-semibold">{r.vehicle}</td>
                <td className="num">{r.reading?.toLocaleString() ?? "—"}</td>
                <td className="num">{r.km !== null && r.status === "OK" ? r.km.toLocaleString() : r.status.startsWith("CHECK") ? <Badge color="amber">check</Badge> : "—"}</td>
                <td className="num">{r.expense?.liters != null ? r.expense.liters.toFixed(1) : "—"}</td>
                <td className="num font-semibold">{r.kmPerLiter !== null ? r.kmPerLiter.toFixed(2) : "—"}</td>
                <td><SourceLink r={r} /></td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">km/L = km since the previous reading ÷ liters of that fill-up. Readings marked &quot;check&quot; (lower than before, or an unusually large jump) are left out of distance and km/L.</p>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
