// Vehicles module: per-truck odometer log joined to Fuel expenses (liters, cost) → distance and km/L.
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { toCents, type Cents } from "@/lib/money";
import { buildLog, periodStats, efficiencyTrend, monthlyEfficiency, latestReading, type FuelIn, type LogRow } from "@/lib/vehicles";
import { getSettings } from "../settings";
import { viewFilter } from "./common";

export const TRUCKS = ["NFS", "NEP", "NIG"] as const;
export type Truck = (typeof TRUCKS)[number];
export const isTruck = (v: string): v is Truck => (TRUCKS as readonly string[]).includes(v);

async function load() {
  const od = schema.odometerReadings, e = schema.expenses, c = schema.expenseCategories;
  const [s, readings, fuel] = await Promise.all([
    getSettings(),
    db.select().from(od).where(await viewFilter(od.source)),
    db.select({ id: e.id, date: e.date, description: e.description, amount: e.amount, liters: e.liters, odometer: e.odometer, vehicle: e.vehicle, source: e.source })
      .from(e).innerJoin(c, eq(c.id, e.categoryId)).where(and(eq(c.name, "Fuel"), sql`${e.vehicle} <> 'SHARED'`, await viewFilter(e.source))),
  ]);
  const byTruck = TRUCKS.map((v) => {
    const f: FuelIn[] = fuel.filter((x) => x.vehicle === v).map((x) => ({ ...x, amount: toCents(x.amount) as Cents, liters: x.liters === null ? null : Number(x.liters) }));
    const r = readings.filter((x) => x.vehicle === v).map((x) => ({ ...x, createdAt: x.createdAt.toISOString() }));
    // Fuel bought without a reading (old workbook rows keep theirs in the separate Odometer Log sheet, so they are not counted)
    const noOdo = fuel.filter((x) => x.vehicle === v && x.odometer === null && x.source !== "IMPORT").map((x) => ({ date: x.date, id: x.id, description: x.description }));
    return { vehicle: v, fuel: f, noOdo, log: buildLog(r, f, s.odometerLargeJumpKm) };
  });
  return { s, byTruck };
}

export async function vehiclesOverview(from: string, to: string) {
  const { s, byTruck } = await load();
  const trucks = byTruck.map(({ vehicle, fuel, log, noOdo }) => ({
    vehicle, latest: latestReading(log), stats: periodStats(log, fuel, from, to), trend: efficiencyTrend(log, fuel, from, to, s.fuelEfficiencyDropPct),
    missingOdometer: noOdo.filter((f) => f.date >= from && f.date <= to).length,
  }));
  const sum = <K extends "distanceKm" | "liters" | "fuelCost" | "effKm" | "effLiters" | "fuelUps">(k: K) => trucks.reduce((a, t) => a + t.stats[k], 0);
  const fleet = {
    distanceKm: sum("distanceKm"), liters: Math.round(sum("liters") * 100) / 100, fuelCost: sum("fuelCost") as Cents, fuelUps: sum("fuelUps"),
    kmPerLiter: sum("effLiters") > 0 ? sum("effKm") / sum("effLiters") : null,
    costPerKm: sum("distanceKm") > 0 ? sum("fuelCost") / 100 / sum("distanceKm") : null,
  };
  const recent = byTruck.flatMap((t) => t.log.map((r) => ({ ...r, vehicle: t.vehicle }))).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  return { trucks, fleet, recent, dropPct: s.fuelEfficiencyDropPct };
}

export async function vehicleDetail(vehicle: Truck, from: string, to: string) {
  const { s, byTruck } = await load();
  const t = byTruck.find((x) => x.vehicle === vehicle)!;
  const rows: LogRow[] = t.log.filter((r) => r.date >= from && r.date <= to).reverse();
  return {
    vehicle, latest: latestReading(t.log), stats: periodStats(t.log, t.fuel, from, to),
    trend: efficiencyTrend(t.log, t.fuel, from, to, s.fuelEfficiencyDropPct), months: monthlyEfficiency(t.log, t.fuel, to),
    rows, missing: t.noOdo.filter((f) => f.date >= from && f.date <= to), dropPct: s.fuelEfficiencyDropPct,
  };
}

/** km/L of each fuel expense that has one (for the Expenses list). */
export async function kmPerLiterByExpense(): Promise<Map<string, number>> {
  const { byTruck } = await load();
  const m = new Map<string, number>();
  for (const t of byTruck) for (const r of t.log) if (r.expense && r.kmPerLiter !== null) m.set(r.expense.id, r.kmPerLiter);
  return m;
}

/** Latest readings per truck (for the expense form's live preview). */
export async function readingsForForm() {
  const od = schema.odometerReadings;
  const rows = await db.select({ vehicle: od.vehicle, date: od.date, reading: od.reading, ref: od.importRef }).from(od).where(sql`${od.reading} is not null`);
  return rows.map((r) => ({ vehicle: r.vehicle as string, date: r.date, reading: r.reading as number, ref: r.ref }));
}
