// Philippine payroll rules (pure functions, integer centavos).
//
// Government contributions are MONTHLY amounts. With weekly pay, each run deducts
// "contributions due for the month so far − contributions already deducted this month",
// computed on the month-to-date compensation (by pay date). Deducting in only the last
// run of the month (the default) or in every run both give the correct monthly total.
//
// Rates live in settings ("payrollRates") so an administrator can update them when an
// agency changes its table — no code change needed.
import type { Cents } from "./money";

export interface TaxBracket { over: number; base: number; rate: number } // pesos
export interface PayrollRates {
  effectiveNote: string;
  sss: { eeRate: number; erRate: number; minMsc: number; maxMsc: number; mscStep: number; ecLow: number; ecHigh: number; ecThresholdMsc: number };
  philhealth: { rate: number; floor: number; ceiling: number };
  pagibig: { eeRateLow: number; eeRate: number; erRate: number; lowThreshold: number; maxFundSalary: number };
  weeklyTax: TaxBracket[];
  annualTax: TaxBracket[];
  thirteenthMonthExempt: number;
  overtimeMultiplier: number;
  hoursPerDay: number;
}

/** 2026 rules: SSS 15% (5% EE / 10% ER, MSC ₱5,000–₱35,000, EC ₱10/₱30), PhilHealth 5% (₱10k–₱100k, split 50/50),
 *  Pag-IBIG 2% / 2% capped at ₱10,000, BIR TRAIN withholding table effective Jan 1 2023, ₱90,000 13th-month exemption. */
export const DEFAULT_PAYROLL_RATES: PayrollRates = {
  effectiveNote: "2026 rates — SSS Circular 2024-006, PhilHealth UHC 5%, HDMF Circular 460, BIR RR 11-2018 Annex E (2023 onwards)",
  sss: { eeRate: 0.05, erRate: 0.10, minMsc: 5000, maxMsc: 35000, mscStep: 500, ecLow: 10, ecHigh: 30, ecThresholdMsc: 15000 },
  philhealth: { rate: 0.05, floor: 10000, ceiling: 100000 },
  pagibig: { eeRateLow: 0.01, eeRate: 0.02, erRate: 0.02, lowThreshold: 1500, maxFundSalary: 10000 },
  weeklyTax: [
    { over: 0, base: 0, rate: 0 },
    { over: 4808, base: 0, rate: 0.15 },
    { over: 7692, base: 432.60, rate: 0.20 },
    { over: 15385, base: 1971.20, rate: 0.25 },
    { over: 38462, base: 7740.45, rate: 0.30 },
    { over: 153846, base: 42355.65, rate: 0.35 },
  ],
  annualTax: [
    { over: 0, base: 0, rate: 0 },
    { over: 250000, base: 0, rate: 0.15 },
    { over: 400000, base: 22500, rate: 0.20 },
    { over: 800000, base: 102500, rate: 0.25 },
    { over: 2000000, base: 402500, rate: 0.30 },
    { over: 8000000, base: 2202500, rate: 0.35 },
  ],
  thirteenthMonthExempt: 90000,
  overtimeMultiplier: 1.25,
  hoursPerDay: 8,
};

const c = (pesos: number) => Math.round(pesos * 100);
const p = (cents: Cents) => cents / 100;

/** SSS Monthly Salary Credit: compensation rounded to the ₱500 bracket (bracket midpoints at ±₱250). */
export function sssMsc(monthlyComp: Cents, r: PayrollRates): number {
  const comp = p(monthlyComp);
  if (comp <= 0) return 0;
  const { minMsc, maxMsc, mscStep } = r.sss;
  if (comp < minMsc + mscStep / 2) return minMsc;
  if (comp >= maxMsc - mscStep / 2) return maxMsc;
  return minMsc + Math.floor((comp - minMsc + mscStep / 2) / mscStep) * mscStep;
}

export function sssContribution(monthlyComp: Cents, r: PayrollRates) {
  const msc = sssMsc(monthlyComp, r);
  if (!msc) return { msc: 0, ee: 0, er: 0, ec: 0 };
  return { msc, ee: c(msc * r.sss.eeRate), er: c(msc * r.sss.erRate), ec: c(msc < r.sss.ecThresholdMsc ? r.sss.ecLow : r.sss.ecHigh) };
}

export function philhealthContribution(monthlyBasic: Cents, r: PayrollRates) {
  if (monthlyBasic <= 0) return { ee: 0, er: 0 };
  const base = Math.min(Math.max(p(monthlyBasic), r.philhealth.floor), r.philhealth.ceiling);
  const total = c(base * r.philhealth.rate);
  const ee = Math.floor(total / 2);
  return { ee, er: total - ee };
}

export function pagibigContribution(monthlyComp: Cents, r: PayrollRates) {
  if (monthlyComp <= 0) return { ee: 0, er: 0 };
  const comp = p(monthlyComp);
  const base = Math.min(comp, r.pagibig.maxFundSalary);
  const eeRate = comp <= r.pagibig.lowThreshold ? r.pagibig.eeRateLow : r.pagibig.eeRate;
  return { ee: c(base * eeRate), er: c(base * r.pagibig.erRate) };
}

export function taxFromTable(taxable: Cents, table: TaxBracket[]): Cents {
  const t = p(taxable);
  if (t <= 0) return 0;
  const b = [...table].reverse().find((x) => t > x.over) ?? table[0];
  return c(b.base + (t - b.over) * b.rate);
}

export interface MonthToDate { gross: Cents; basic: Cents; sssEe: Cents; sssEr: Cents; ec: Cents; phicEe: Cents; phicEr: Cents; hdmfEe: Cents; hdmfEr: Cents }
export const EMPTY_MTD: MonthToDate = { gross: 0, basic: 0, sssEe: 0, sssEr: 0, ec: 0, phicEe: 0, phicEr: 0, hdmfEe: 0, hdmfEr: 0 };

export interface ItemInput {
  daysWorked: number; dailyRate: Cents;
  trips: number; tripRate: Cents;
  otHours: number; otHourlyRate: Cents | null; // null → daily ÷ hours × multiplier
  otherTaxable: Cents; otherNonTaxable: Cents;
  thirteenthMonth: Cents;
  loanDeductions: Cents; otherDeductions: Cents;
  isMinimumWageEarner: boolean;
}

export interface ItemContext {
  rates: PayrollRates;
  deductContributions: boolean;
  /** Finalized runs earlier in the same month (by pay date), excluding this run */
  monthToDate: MonthToDate;
  /** 13th-month / other benefits already paid this year, excluding this run */
  ytdThirteenth: Cents;
}

export function computeItem(i: ItemInput, ctx: ItemContext) {
  const r = ctx.rates;
  const basicPay = Math.round(i.daysWorked * i.dailyRate);
  const tripPay = Math.round(i.trips * i.tripRate);
  const otRate = i.otHourlyRate ?? Math.round((i.dailyRate / r.hoursPerDay) * r.overtimeMultiplier);
  const otPay = Math.round(i.otHours * otRate);
  const regularGross = basicPay + tripPay + otPay + i.otherTaxable; // compensation subject to SSS
  const gross = regularGross + i.otherNonTaxable + i.thirteenthMonth;

  let sssEe = 0, sssEr = 0, ec = 0, phicEe = 0, phicEr = 0, hdmfEe = 0, hdmfEr = 0;
  if (ctx.deductContributions) {
    const m = ctx.monthToDate;
    const s = sssContribution(m.gross + regularGross, r);
    const ph = philhealthContribution(m.basic + basicPay, r);
    const pg = pagibigContribution(m.basic + basicPay, r);
    sssEe = Math.max(0, s.ee - m.sssEe); sssEr = Math.max(0, s.er - m.sssEr); ec = Math.max(0, s.ec - m.ec);
    phicEe = Math.max(0, ph.ee - m.phicEe); phicEr = Math.max(0, ph.er - m.phicEr);
    hdmfEe = Math.max(0, pg.ee - m.hdmfEe); hdmfEr = Math.max(0, pg.er - m.hdmfEr);
  }
  const eeContrib = sssEe + phicEe + hdmfEe;
  const exemptLeft = Math.max(0, c(r.thirteenthMonthExempt) - ctx.ytdThirteenth);
  const taxable13th = Math.max(0, i.thirteenthMonth - exemptLeft);
  const taxableIncome = i.isMinimumWageEarner ? 0 : Math.max(0, regularGross - eeContrib + taxable13th);
  const withholdingTax = taxFromTable(taxableIncome, r.weeklyTax);
  const totalDeductions = eeContrib + withholdingTax + i.loanDeductions + i.otherDeductions;
  return {
    basicPay, tripPay, otRate, otPay, gross, regularGross,
    sssEe, sssEr, ec, phicEe, phicEr, hdmfEe, hdmfEr, eeContrib,
    erContrib: sssEr + ec + phicEr + hdmfEr,
    taxableIncome, withholdingTax, totalDeductions,
    netPay: gross - totalDeductions,
  };
}

/** 13th-month pay due: 1/12 of basic pay earned in the year (PD 851), less what was already paid. */
export const thirteenthMonthDue = (ytdBasic: Cents, alreadyPaid: Cents) => Math.max(0, Math.round(ytdBasic / 12) - alreadyPaid);

/** Year-end annualization (BIR Form 2316 figures). */
export function annualize(y: { gross: Cents; nonTaxable: Cents; thirteenth: Cents; eeContrib: Cents; withheld: Cents; isMinimumWageEarner: boolean }, r: PayrollRates) {
  const exempt13 = Math.min(y.thirteenth, c(r.thirteenthMonthExempt));
  const taxable = y.isMinimumWageEarner ? 0 : Math.max(0, y.gross - y.nonTaxable - exempt13 - y.eeContrib);
  const taxDue = taxFromTable(taxable, r.annualTax);
  return { exempt13, nonTaxableTotal: y.gross - taxable, taxable, taxDue, withheld: y.withheld, difference: taxDue - y.withheld };
}

/** Monday–Sunday week containing (or before) a date. */
export function weekOf(isoDate: string) {
  const d = new Date(isoDate + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  const start = new Date(d); start.setUTCDate(d.getUTCDate() - dow);
  const end = new Date(start); end.setUTCDate(start.getUTCDate() + 6);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}
