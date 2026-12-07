import { describe, it, expect } from "vitest";
import {
  DEFAULT_PAYROLL_RATES as R, sssMsc, sssContribution, philhealthContribution, pagibigContribution, taxFromTable,
  computeItem, EMPTY_MTD, thirteenthMonthDue, annualize, weekOf,
} from "@/lib/payroll";

const peso = (n: number) => Math.round(n * 100);

describe("SSS (2026: 15% of MSC, 5% EE / 10% ER, MSC ₱5,000–₱35,000)", () => {
  it("finds the monthly salary credit bracket", () => {
    expect(sssMsc(peso(4000), R)).toBe(5000);
    expect(sssMsc(peso(5249.99), R)).toBe(5000);
    expect(sssMsc(peso(5250), R)).toBe(5500);
    expect(sssMsc(peso(14_760), R)).toBe(15000);
    expect(sssMsc(peso(20_000), R)).toBe(20000);
    expect(sssMsc(peso(34_749.99), R)).toBe(34500);
    expect(sssMsc(peso(40_000), R)).toBe(35000);
  });
  it("matches the published shares, including EC", () => {
    expect(sssContribution(peso(5000), R)).toEqual({ msc: 5000, ee: peso(250), er: peso(500), ec: peso(10) });
    expect(sssContribution(peso(15000), R)).toEqual({ msc: 15000, ee: peso(750), er: peso(1500), ec: peso(30) });
    expect(sssContribution(peso(20000), R).ee).toBe(peso(1000));
    expect(sssContribution(peso(40000), R)).toEqual({ msc: 35000, ee: peso(1750), er: peso(3500), ec: peso(30) });
  });
});

describe("PhilHealth (5%, ₱10k floor, ₱100k ceiling, 50/50) and Pag-IBIG (2%/2%, ₱10k cap)", () => {
  it("applies floor and ceiling", () => {
    expect(philhealthContribution(peso(8000), R)).toEqual({ ee: peso(250), er: peso(250) });
    expect(philhealthContribution(peso(20000), R)).toEqual({ ee: peso(500), er: peso(500) });
    expect(philhealthContribution(peso(150000), R)).toEqual({ ee: peso(2500), er: peso(2500) });
  });
  it("caps Pag-IBIG at ₱200 each and uses 1% EE at ₱1,500 and below", () => {
    expect(pagibigContribution(peso(15000), R)).toEqual({ ee: peso(200), er: peso(200) });
    expect(pagibigContribution(peso(1000), R)).toEqual({ ee: peso(10), er: peso(20) });
  });
});

describe("BIR withholding (TRAIN, 2023 onwards)", () => {
  it("weekly table", () => {
    expect(taxFromTable(peso(4808), R.weeklyTax)).toBe(0);
    expect(taxFromTable(peso(6000), R.weeklyTax)).toBe(peso(178.80));
    expect(taxFromTable(peso(10000), R.weeklyTax)).toBe(peso(894.20));
  });
  it("annual table", () => {
    expect(taxFromTable(peso(250000), R.annualTax)).toBe(0);
    expect(taxFromTable(peso(500000), R.annualTax)).toBe(peso(42500));
    expect(taxFromTable(peso(1000000), R.annualTax)).toBe(peso(152500));
  });
});

describe("weekly pay item", () => {
  const base = { daysWorked: 6, dailyRate: peso(700), trips: 2, tripRate: peso(500), otHours: 4, otHourlyRate: null, otherTaxable: 0, otherNonTaxable: 0, thirteenthMonth: 0, loanDeductions: peso(500), otherDeductions: 0, isMinimumWageEarner: false };
  it("computes earnings: days × rate, trips, overtime at 125% of hourly", () => {
    const r = computeItem(base, { rates: R, deductContributions: false, monthToDate: EMPTY_MTD, ytdThirteenth: 0 });
    expect(r.basicPay).toBe(peso(4200));
    expect(r.tripPay).toBe(peso(1000));
    expect(r.otRate).toBe(peso(109.38)); // 700/8 × 1.25 = 109.375
    expect(r.otPay).toBe(peso(437.52));
    expect(r.gross).toBe(peso(5637.52));
    expect(r.withholdingTax).toBe(taxFromTable(peso(5637.52), R.weeklyTax));
    expect(r.netPay).toBe(r.gross - r.withholdingTax - peso(500));
  });
  it("deducts monthly contributions on month-to-date pay, net of what was already deducted", () => {
    const mtd = { ...EMPTY_MTD, gross: peso(16_000), basic: peso(12_600) };
    const r = computeItem(base, { rates: R, deductContributions: true, monthToDate: mtd, ytdThirteenth: 0 });
    // month gross 21,637.52 → MSC 21,500; basic 16,800
    expect(r.sssEe).toBe(peso(1075));
    expect(r.sssEr).toBe(peso(2150));
    expect(r.ec).toBe(peso(30));
    expect(r.phicEe).toBe(peso(420));
    expect(r.hdmfEe).toBe(peso(200));
    // second deduction in the same month only tops up the difference
    const mtd2 = { ...mtd, sssEe: peso(1000), sssEr: peso(2000), ec: peso(30), phicEe: peso(400), phicEr: peso(400), hdmfEe: peso(200), hdmfEr: peso(200) };
    const r2 = computeItem(base, { rates: R, deductContributions: true, monthToDate: mtd2, ytdThirteenth: 0 });
    expect([r2.sssEe, r2.ec, r2.phicEe, r2.hdmfEe]).toEqual([peso(75), 0, peso(20), 0]);
  });
  it("minimum wage earners have no withholding tax; 13th month above ₱90k is taxable", () => {
    expect(computeItem({ ...base, isMinimumWageEarner: true }, { rates: R, deductContributions: false, monthToDate: EMPTY_MTD, ytdThirteenth: 0 }).withholdingTax).toBe(0);
    const r = computeItem({ ...base, thirteenthMonth: peso(20000) }, { rates: R, deductContributions: false, monthToDate: EMPTY_MTD, ytdThirteenth: peso(80000) });
    expect(r.taxableIncome).toBe(peso(5637.52) + peso(10000));
  });
});

describe("13th month and year-end", () => {
  it("13th month = 1/12 of basic pay earned, less paid", () => {
    expect(thirteenthMonthDue(peso(180000), 0)).toBe(peso(15000));
    expect(thirteenthMonthDue(peso(180000), peso(15000))).toBe(0);
  });
  it("annualizes for BIR Form 2316", () => {
    const a = annualize({ gross: peso(420000), nonTaxable: 0, thirteenth: peso(30000), eeContrib: peso(20000), withheld: peso(15000), isMinimumWageEarner: false }, R);
    expect(a.taxable).toBe(peso(370000));
    expect(a.taxDue).toBe(peso(18000));
    expect(a.difference).toBe(peso(3000));
  });
  it("week helper", () => { expect(weekOf("2026-12-07")).toEqual({ start: "2026-12-07", end: "2026-12-13" }); expect(weekOf("2026-12-13").start).toBe("2026-12-07"); });
});
