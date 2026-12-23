import { describe, it, expect } from "vitest";
import { buildLog, periodStats, efficiencyTrend, monthlyEfficiency, latestReading, shiftMonths, addDays } from "@/lib/vehicles";

const r = (id: string, date: string, reading: number | null, ref: string | null = null) => ({ id, date, reading, source: "MANUAL", importRef: ref, notes: null });
const f = (id: string, date: string, liters: number | null, amount: number, odometer: number | null = 1) => ({ id, date, description: "Diesel", amount, liters, odometer });

describe("vehicle fuel efficiency", () => {
  const fuel = [f("e1", "2026-12-01", 100, 600000), f("e2", "2026-12-10", 120, 720000), f("e3", "2026-12-20", 125, 750000), f("e4", "2026-12-22", 30, 180000, null)];
  const log = buildLog([
    r("o0", "2026-11-20", 100_000),
    r("o1", "2026-12-01", 100_380, "exp:e1"),
    r("o2", "2026-12-10", 100_860, "exp:e2"),
    r("o3", "2026-12-15", 101_000),            // manual reading, no fuel
    r("o4", "2026-12-20", 101_500, "exp:e3"),
  ], fuel, 3000);

  it("links readings to their fuel-ups and computes km/L per fill-up", () => {
    expect(log.map((x) => x.km)).toEqual([null, 380, 480, 140, 500]);
    expect(log[1].kmPerLiter).toBeCloseTo(3.8);
    expect(log[2].kmPerLiter).toBeCloseTo(4.0);
    expect(log[3].kmPerLiter).toBeNull();
    expect(log[4].expense?.id).toBe("e3");
    expect(latestReading(log)?.reading).toBe(101_500);
  });

  it("totals a period: distance, liters and cost from all fuel, km/L only where both are known", () => {
    const s = periodStats(log, fuel, "2026-12-01", "2026-12-31");
    expect(s.distanceKm).toBe(380 + 480 + 140 + 500);
    expect(s.liters).toBe(375);
    expect(s.fuelCost).toBe(2250000);
    expect(s.kmPerLiter).toBeCloseTo((380 + 480 + 500) / (100 + 120 + 125));
    expect(s.costPerKm).toBeCloseTo(22500 / 1500);
  });

  it("ignores negative readings and flags a drop in km/L", () => {
    const fuel2 = [f("a", "2026-09-10", 100, 1), f("b", "2026-12-10", 100, 1), f("c", "2026-12-12", 100, 1)];
    const log2 = buildLog([r("1", "2026-09-01", 1000), r("2", "2026-09-10", 1400, "exp:a"), r("3", "2026-12-10", 1700, "exp:b"), r("4", "2026-12-12", 1600, "exp:c")], fuel2, 3000);
    expect(log2[3].status).toMatch(/negative/);
    expect(log2[3].kmPerLiter).toBeNull();
    const t = efficiencyTrend(log2, fuel2, "2026-12-01", "2026-12-31", 10);
    expect(t.baseline).toBeCloseTo(4);
    expect(t.changePct).toBeCloseTo(-25);
    expect(t.flagged).toBe(true);
  });

  it("builds a monthly series and shifts dates safely", () => {
    const m = monthlyEfficiency(log, fuel, "2026-12-23", 3);
    expect(m.map((x) => x.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(m[2].kmPerLiter).toBeCloseTo(1360 / 345);
    expect(shiftMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
  });
});
