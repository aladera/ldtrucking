// Parses TruckingDashboard.xlsx (or a workbook with the same sheet layout) into
// validated import rows. Pure: no database access, so it can be unit-tested
// against the real workbook. Rules:
//  - Columns are located by their header text, not by fixed letters.
//  - Formula cells are NEVER imported as transactions (totals, running balances,
//    month helpers and summary sheets are recalculated by the system instead).
//  - Instruction / note rows are skipped.
//  - Every row carries errors (block import) and warnings (import, but review).
import ExcelJS from "exceljs";
import { dateToISO, type ISODate } from "@/lib/dates";
import { parseBillingPeriod, vatDueDate } from "@/lib/finance";
import { toCents, type Cents } from "@/lib/money";

export type SheetKey = "expenses" | "collections" | "bank" | "budget" | "vat" | "fees" | "odometer";

export interface ImportRow<T = Record<string, unknown>> {
  sheet: SheetKey;
  row: number;          // Excel row number
  ref: string;          // "Expense Log!12"
  data: T;
  errors: string[];
  warnings: string[];
  duplicateOf?: string; // set later by the duplicate check
}

export interface ExpenseData { date: ISODate; description: string; vehicle: "NFS" | "NEP" | "NIG" | "SHARED"; category: string; categoryMatched: boolean; originalCategory: string | null; amount: Cents; odometer: number | null }
export interface CollectionData { date: ISODate | null; billingPeriod: string | null; periodStart: ISODate | null; periodEnd: ISODate | null; netAmount: Cents; taxAmount: Cents; grossAmount: Cents; excluded: boolean; excludedReason: string | null; remarks: string | null; depositRef?: string | null }
export interface BankData { date: ISODate; sequence: number; checkAmount: Cents | null; cashOut: Cents; cashIn: Cents; affectsBalance: boolean; description: string; cashInRef?: string | null }
export interface BudgetData { date: ISODate; sequence: number; type: "ALLOCATION" | "WEEKLY_EXPENSE" | "ADJUSTMENT"; amount: Cents; dateCoverage: string | null; statedBalance: Cents | null; remarks: string | null }
export interface VatData { year: number; quarter: number; dueDate: ISODate; payable: Cents | null; remitted: Cents | null; paymentDate: ISODate | null; notes: string | null }
export interface FeeData { year: number; month: number; feeAmount: Cents | null; paid: boolean; paymentDate: ISODate | null; notes: string | null }
export interface OdometerData { vehicle: "NFS" | "NEP" | "NIG"; date: ISODate; reading: number | null; notes: string | null; fromExpenseRef?: string }

export interface ParsedWorkbook {
  sheetsFound: string[];
  expenses: ImportRow<ExpenseData>[];
  collections: ImportRow<CollectionData>[];
  bank: ImportRow<BankData>[];
  budget: ImportRow<BudgetData>[];
  vat: ImportRow<VatData>[];
  fees: ImportRow<FeeData>[];
  odometer: ImportRow<OdometerData>[];
  bankOpening: { date: ISODate; balance: Cents; ref: string } | null;
  budgetBeginning: { date: ISODate | null; balance: Cents; ref: string } | null;
  notes: { level: "info" | "warning"; text: string }[];
  /** Totals cached in the workbook's own formula cells, for reconciliation */
  workbookTotals: Record<string, number | null>;
}

export const SHEET_LABELS: Record<SheetKey, string> = {
  expenses: "Expense Log", collections: "Billing Collection", bank: "Bank Cash Flow", budget: "Expenses & Budget",
  vat: "VAT Payment Tracker", fees: "Accounting Fee Ledger", odometer: "Odometer Log",
};
export const SUMMARY_SHEETS = ["Dashboard", "Monthly Summary", "Vehicle Summary", "Cash Flow"];

// ------------------------------------------------------------------ cell helpers
type Cell = ExcelJS.CellValue;
const isFormula = (v: Cell) => !!v && typeof v === "object" && ("formula" in v || "sharedFormula" in v);
const formulaResult = (v: Cell): unknown => (isFormula(v) ? (v as { result?: unknown }).result : undefined);
function raw(v: Cell): unknown {
  if (v && typeof v === "object" && "richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join("");
  if (v && typeof v === "object" && "text" in v && "hyperlink" in v) return (v as ExcelJS.CellHyperlinkValue).text;
  return v;
}
const str = (v: Cell): string | null => { if (isFormula(v)) return null; const r = raw(v); if (r === null || r === undefined) return null; const s = String(r).trim(); return s === "" ? null : s; };
const num = (v: Cell): number | null => { if (isFormula(v)) return null; const r = raw(v); if (typeof r === "number" && isFinite(r)) return r; if (typeof r === "string" && /^-?[\d,]+(\.\d+)?$/.test(r.trim())) return Number(r.replace(/,/g, "")); return null; };
const date = (v: Cell): ISODate | null => {
  if (isFormula(v)) return null;
  const r = raw(v);
  if (r instanceof Date && !isNaN(r.getTime())) return dateToISO(r);
  if (typeof r === "string" && /^\d{4}-\d{2}-\d{2}/.test(r)) return r.slice(0, 10);
  return null;
};
const isBlank = (v: Cell) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const cents = (n: number | null) => (n === null ? null : toCents(n));

function headerMap(ws: ExcelJS.Worksheet, rowNo: number): Map<string, number> {
  const m = new Map<string, number>();
  ws.getRow(rowNo).eachCell((c, col) => { const s = str(c.value); if (s) m.set(s.toLowerCase().replace(/\s+/g, " ").trim(), col); });
  return m;
}
function col(h: Map<string, number>, ...names: string[]): number | null {
  for (const n of names) for (const [k, v] of h) if (k.startsWith(n.toLowerCase())) return v;
  return null;
}
function findHeaderRow(ws: ExcelJS.Worksheet, first: string, maxRow = 15): number | null {
  for (let r = 1; r <= maxRow; r++) {
    const v = str(ws.getRow(r).getCell(1).value);
    if (v && v.toLowerCase().startsWith(first.toLowerCase())) return r;
  }
  return null;
}
const looksLikeNote = (s: string | null) => !!s && (s.length > 60 || /^(how to|note|open items|reconstructed|corrected|row \d|legend|assumptions|•)/i.test(s));

function mapVehicle(s: string | null): ExpenseData["vehicle"] | null {
  if (!s) return null;
  const t = s.trim().toUpperCase();
  if (t === "NFS" || t === "NEP" || t === "NIG") return t;
  if (t.startsWith("SHARED") || t.includes("COMPANY")) return "SHARED";
  return null;
}

// ------------------------------------------------------------------ main
export async function parseWorkbook(buffer: ArrayBuffer | Buffer, opts: { categories: string[]; feeYear?: number; defaultClient?: string }): Promise<ParsedWorkbook> {
  const wb = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await wb.xlsx.load(buffer as any);
  const out: ParsedWorkbook = {
    sheetsFound: wb.worksheets.map((w) => w.name), expenses: [], collections: [], bank: [], budget: [], vat: [], fees: [], odometer: [],
    bankOpening: null, budgetBeginning: null, notes: [], workbookTotals: {},
  };
  const sheet = (name: string) => wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());
  const missing = Object.values(SHEET_LABELS).filter((n) => !sheet(n));
  if (missing.length) out.notes.push({ level: "warning", text: `Sheets not found (skipped): ${missing.join(", ")}.` });
  const catLookup = new Map(opts.categories.map((c) => [c.toLowerCase(), c]));

  // ---------------- Expense Log
  const el = sheet("Expense Log");
  let lastFormulaRow = 0;
  if (el) {
    const hr = findHeaderRow(el, "Date") ?? 1;
    const h = headerMap(el, hr);
    const c = { date: col(h, "date") ?? 1, desc: col(h, "description") ?? 3, veh: col(h, "vehicle") ?? 4, cat: col(h, "category group", "category") ?? 5,
      orig: col(h, "category (original)", "original") ?? 6, amt: col(h, "amount") ?? 7, odo: col(h, "odometer") ?? 8 };
    el.eachRow({ includeEmpty: false }, (row, r) => {
      if (r <= hr) return;
      const v = (i: number) => row.getCell(i).value;
      const amtCell = v(c.amt);
      if (isFormula(amtCell)) {
        // e.g. the TOTAL row — note how far the workbook's own SUM reaches
        const f = String((amtCell as { formula?: string }).formula ?? "");
        const m = f.match(/G\d+:G(\d+)/i); if (m) lastFormulaRow = Number(m[1]);
        out.workbookTotals.expenseLogTotal = Number(formulaResult(amtCell) ?? NaN) || null;
        return;
      }
      const d = str(v(c.date)) && !date(v(c.date)) ? null : date(v(c.date));
      const desc = str(v(c.desc));
      if (!d && looksLikeNote(str(v(c.date)))) return; // instruction row
      if (!d && !desc && isBlank(amtCell)) return;
      const errors: string[] = [], warnings: string[] = [];
      const amount = num(amtCell);
      const vehicle = mapVehicle(str(v(c.veh)));
      const catRaw = str(v(c.cat));
      const matched = catRaw ? catLookup.get(catRaw.toLowerCase()) : undefined;
      if (!d) errors.push("Missing or invalid date");
      if (!desc) errors.push("Missing description");
      if (amount === null) errors.push("Missing or non-numeric amount");
      else if (amount <= 0) errors.push("Amount must be greater than zero");
      if (!vehicle) errors.push(`Unknown vehicle "${str(v(c.veh)) ?? ""}"`);
      if (!catRaw) warnings.push("No category — will be filed under Others / Miscellaneous");
      else if (!matched) warnings.push(`Category "${catRaw}" not in the category list — will be filed under Others / Miscellaneous`);
      const odoN = num(v(c.odo));
      const odometer = odoN === null ? null : Math.round(odoN);
      if (odometer !== null && vehicle === "SHARED") warnings.push("Odometer reading on a Shared expense is kept on the expense but not added to the Odometer Log");
      out.expenses.push({
        sheet: "expenses", row: r, ref: `Expense Log!${r}`, errors, warnings,
        data: { date: d ?? "", description: desc ?? "", vehicle: vehicle ?? "SHARED", category: matched ?? "Others / Miscellaneous", categoryMatched: !!matched,
          originalCategory: str(v(c.orig)), amount: amount === null ? 0 : toCents(amount), odometer },
      });
    });
    // duplicates inside the file (same date, vehicle, amount and description)
    const seen = new Map<string, number>();
    for (const x of out.expenses) {
      const k = `${x.data.date}|${x.data.vehicle}|${x.data.amount}|${x.data.description.toLowerCase()}`;
      if (seen.has(k)) x.warnings.push(`Same date, vehicle, amount and description as row ${seen.get(k)} — check it is not entered twice`); else seen.set(k, x.row);
    }
    if (lastFormulaRow) {
      const beyond = out.expenses.filter((x) => x.row > lastFormulaRow && !x.errors.length);
      if (beyond.length) {
        const sum = beyond.reduce((a, x) => a + x.data.amount, 0);
        out.notes.push({ level: "warning", text: `The workbook's TOTAL and summary formulas only add up to row ${lastFormulaRow}. ${beyond.length} expense rows below it (₱${(sum / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}) were missing from the workbook's own totals. The system includes every row.` });
      }
    }
  }

  // ---------------- Billing Collection
  const bc = sheet("Billing Collection");
  if (bc) {
    const hr = findHeaderRow(bc, "Date") ?? 1;
    const h = headerMap(bc, hr);
    const c = { date: col(h, "date") ?? 1, period: col(h, "billing period") ?? 2, amt: col(h, "check amount", "amount") ?? 3, tax: col(h, "tax") ?? 4, note: col(h, "flag", "note", "remarks") ?? 5 };
    let lastYear = 0;
    bc.eachRow({ includeEmpty: false }, (row, r) => {
      if (r <= hr) return;
      const v = (i: number) => row.getCell(i).value;
      if (isFormula(v(c.amt))) { out.workbookTotals.collectionsTotal = Number(formulaResult(v(c.amt)) ?? NaN) || null; return; }
      const d = date(v(c.date)), period = str(v(c.period)), amount = num(v(c.amt)), tax = num(v(c.tax)), note = str(v(c.note));
      if (!d && !period && amount === null) return;
      if (!d && !amount && looksLikeNote(str(v(c.date)))) return;
      if (period && /^total/i.test(period)) return;
      const errors: string[] = [], warnings: string[] = [];
      const parsed = period ? parseBillingPeriod(period, d, lastYear || (d ? Number(d.slice(0, 4)) : new Date().getFullYear())) : null;
      if (parsed) lastYear = Number(parsed.start.slice(0, 4));
      const dupFlag = !!note && /duplicate/i.test(note);
      if (amount !== null && amount < 0) errors.push("Negative check amount");
      if (amount !== null && amount > 0 && !d && !dupFlag) warnings.push("Amount received but no date — will count as received with no collection month");
      if (!parsed && period && !dupFlag) warnings.push(`Billing period "${period}" could not be read as dates`);
      if (dupFlag) warnings.push("Flagged as a possible duplicate in the workbook — imported as EXCLUDED from all totals until reviewed");
      if (amount === null || amount === 0) warnings.push("Billed, not yet collected — no billed amount in the workbook; enter it once known");
      const net = amount ? toCents(amount) : 0, taxC = tax ? toCents(tax) : 0;
      out.collections.push({
        sheet: "collections", row: r, ref: `Billing Collection!${r}`, errors, warnings,
        data: { date: d, billingPeriod: dupFlag && period?.startsWith("(") ? null : period, periodStart: parsed?.start ?? null, periodEnd: parsed?.end ?? null,
          netAmount: net, taxAmount: taxC, grossAmount: net + taxC, excluded: dupFlag, excludedReason: dupFlag ? note : null, remarks: dupFlag ? null : note },
      });
    });
    if (!opts.defaultClient) out.notes.push({ level: "info", text: "The Billing Collection sheet does not name the client. Collections are imported with the client “Customer (not named in workbook)” — set a default client in Settings first if you prefer." });
  }

  // ---------------- Bank Cash Flow
  const bk = sheet("Bank Cash Flow");
  if (bk) {
    const hr = findHeaderRow(bk, "Date") ?? 1;
    const h = headerMap(bk, hr);
    const c = { date: col(h, "date") ?? 1, check: col(h, "check amount") ?? 2, out: col(h, "out") ?? 3, in: col(h, "in (") ?? col(h, "in") ?? 4, aff: col(h, "affects") ?? 5, bal: col(h, "running balance") ?? 6, rem: col(h, "remarks", "description") ?? 7 };
    let lastDate: ISODate | null = null;
    const seqByDate = new Map<string, number>();
    let lastBalance: number | null = null;
    bk.eachRow({ includeEmpty: false }, (row, r) => {
      if (r <= hr) return;
      const v = (i: number) => row.getCell(i).value;
      const balCell = v(c.bal);
      if (isFormula(balCell)) { const res = formulaResult(balCell); if (typeof res === "number") lastBalance = res; }
      const d = date(v(c.date)), rem = str(v(c.rem));
      const check = num(v(c.check)), outA = num(v(c.out)), inA = num(v(c.in));
      if (!d && looksLikeNote(str(v(c.date)))) return;
      if (!out.bankOpening && rem && /beginning balance|opening/i.test(rem) && num(balCell) !== null && d) {
        out.bankOpening = { date: d, balance: toCents(num(balCell)!), ref: `Bank Cash Flow!${r}` };
        lastDate = d;
        return;
      }
      if (check === null && outA === null && inA === null) {
        if (rem || d) out.notes.push({ level: "info", text: `Bank Cash Flow row ${r} (“${rem ?? d}”) has no amounts — kept out of the ledger (it was a balance check-point line).` });
        return;
      }
      const errors: string[] = [], warnings: string[] = [];
      let dd = d;
      if (!dd) { dd = lastDate; warnings.push(lastDate ? `No date in the workbook — using the previous row's date (${lastDate})` : "No date"); if (!lastDate) errors.push("Missing date"); }
      if (dd) lastDate = dd;
      const affRaw = (str(v(c.aff)) ?? "").toLowerCase();
      const affects = affRaw !== "no";
      if ((outA ?? 0) < 0 || (inA ?? 0) < 0) errors.push("Negative amount");
      if (!rem) warnings.push("No description in the workbook");
      if (!affects && (inA ?? 0) > 0) warnings.push("Marked “No” with a Cash In amount — the whole row is excluded from the balance");
      const seq = (seqByDate.get(dd ?? "") ?? 0) + 1; seqByDate.set(dd ?? "", seq);
      out.bank.push({ sheet: "bank", row: r, ref: `Bank Cash Flow!${r}`, errors, warnings,
        data: { date: dd ?? "", sequence: seq, checkAmount: cents(check), cashOut: outA ? toCents(outA) : 0, cashIn: inA ? toCents(inA) : 0, affectsBalance: affects, description: rem ?? "(no description)" } });
    });
    if (!out.bankOpening) out.notes.push({ level: "warning", text: "No beginning-balance row found in Bank Cash Flow — set the opening balance on the bank account after importing." });
    out.workbookTotals.bankFinalBalance = lastBalance;
  }

  // Link collections to the bank deposit that received them: a bank row whose Check
  // Amount equals the collection's check amount within ±7 days; the deposit is the first
  // row with Cash In on that date from that row onward. Prevents double counting.
  for (const ci of out.collections) {
    if (!ci.data.netAmount || ci.data.excluded || !ci.data.date) continue;
    const idx = out.bank.findIndex((b) => b.data.checkAmount === ci.data.netAmount && Math.abs(Date.parse(b.data.date) - Date.parse(ci.data.date!)) <= 7 * 864e5);
    if (idx < 0) continue;
    const dep = out.bank.slice(idx).find((b) => b.data.date === out.bank[idx].data.date && b.data.cashIn > 0 && !b.data.cashInRef);
    if (!dep) continue;
    dep.data.cashInRef = ci.ref; ci.data.depositRef = dep.ref;
    if (dep.data.cashIn !== ci.data.netAmount) dep.warnings.push(`Deposit of collection ${ci.data.billingPeriod}: ₱${(dep.data.cashIn / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} deposited out of a ₱${(ci.data.netAmount / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })} check (the rest was taken out before deposit)`);
    ci.warnings.push(`Linked to bank deposit on ${dep.data.date} (${dep.ref}) — counted once in the bank balance`);
  }

  // ---------------- Expenses & Budget
  const eb = sheet("Expenses & Budget");
  if (eb) {
    const title = str(eb.getRow(1).getCell(1).value);
    const hr = findHeaderRow(eb, "Date") ?? 2;
    const h = headerMap(eb, hr);
    const c = { date: col(h, "date") ?? 1, exp: col(h, "weekly expenses") ?? 2, cov: col(h, "date coverage") ?? 3, alloc: col(h, "budget allocation") ?? 4, rem: col(h, "remaining balance") ?? 7,
      stated: col(h, "stated remaining") ?? 8, remarks: col(h, "remarks") ?? 10 };
    const m = title?.match(/beginning balance[^:]*\(([^)]+)\)[^:]*:\s*(?:php|₱)?\s*([\d,]+\.?\d*)/i);
    const titleBal = m ? toCents(Number(m[2].replace(/,/g, ""))) : null;
    let lastDate: ISODate | null = null;
    let seq = 0;
    let lastRemaining: number | null = null;
    eb.eachRow({ includeEmpty: false }, (row, r) => {
      if (r <= hr) return;
      const v = (i: number) => row.getCell(i).value;
      const rc = v(c.rem); if (isFormula(rc)) { const res = formulaResult(rc); if (typeof res === "number") lastRemaining = res; }
      const d = date(v(c.date));
      if (!d && looksLikeNote(str(v(c.date)))) return;
      const exp = num(v(c.exp)), alloc = num(v(c.alloc)), stated = num(v(c.stated));
      const remarks = str(v(c.remarks)), cov = str(v(c.cov));
      if (exp === null && alloc === null && stated === null) return;
      // First allocation that equals the title's beginning balance = the beginning balance itself
      if (!out.budgetBeginning && alloc !== null && (titleBal === null || toCents(alloc) === titleBal) && exp === null) {
        out.budgetBeginning = { date: d, balance: toCents(alloc), ref: `Expenses & Budget!${r}` };
        if (d) lastDate = d;
        return;
      }
      if (exp === null && alloc === null) {
        // a stated-balance check-point row → attach to the previous entry
        const prev = out.budget[out.budget.length - 1];
        if (prev && prev.data.statedBalance === null) { prev.data.statedBalance = toCents(stated!); prev.warnings.push(`Source balance from row ${r} attached to this entry${remarks ? ` (${remarks})` : ""}`); }
        else out.notes.push({ level: "info", text: `Expenses & Budget row ${r}: stated balance with no amount could not be attached — skipped.` });
        return;
      }
      const errors: string[] = [], warnings: string[] = [];
      let dd = d;
      let type: BudgetData["type"] = exp !== null ? "WEEKLY_EXPENSE" : "ALLOCATION";
      if (!dd) {
        dd = lastDate; type = exp !== null ? "WEEKLY_EXPENSE" : "ADJUSTMENT";
        warnings.push(`No date in the workbook — dated ${lastDate ?? "?"} (previous row) and imported as ${type === "ADJUSTMENT" ? "an adjustment" : "an expense"}; please confirm and label it`);
        if (!lastDate) errors.push("Missing date");
      }
      if (exp !== null && alloc !== null) warnings.push("Row has both an expense and an allocation — imported as the expense only; add the allocation separately");
      if (dd) lastDate = dd;
      seq++;
      const amount = toCents((exp ?? alloc)!);
      if (amount <= 0 && type !== "ADJUSTMENT") errors.push("Amount must be greater than zero");
      out.budget.push({ sheet: "budget", row: r, ref: `Expenses & Budget!${r}`, errors, warnings,
        data: { date: dd ?? "", sequence: seq, type, amount, dateCoverage: cov, statedBalance: stated === null ? null : toCents(stated), remarks } });
    });
    if (out.budgetBeginning && !out.budgetBeginning.date && m) out.budgetBeginning.date = null;
    out.workbookTotals.budgetRemaining = lastRemaining;
  }

  // ---------------- VAT
  const vt = sheet("VAT Payment Tracker");
  if (vt) {
    const hr = findHeaderRow(vt, "Quarter", 20);
    if (hr) {
      const h = headerMap(vt, hr);
      const c = { q: col(h, "quarter") ?? 1, due: col(h, "due date") ?? 2, pay: col(h, "actual payable") ?? 3, rem: col(h, "amount remitted") ?? 4, pd: col(h, "payment date") ?? 5, notes: col(h, "notes") ?? 9 };
      for (let r = hr + 1; r <= Math.min(vt.rowCount, hr + 30); r++) {
        const row = vt.getRow(r); const v = (i: number) => row.getCell(i).value;
        const q = str(v(c.q)); if (!q) continue;
        const qm = q.match(/^Q([1-4])$/i); if (!qm) continue;
        const quarter = Number(qm[1]);
        const due = date(v(c.due));
        const errors: string[] = [], warnings: string[] = [];
        const year = due ? (quarter === 4 && Number(due.slice(5, 7)) <= 3 ? Number(due.slice(0, 4)) - 1 : Number(due.slice(0, 4))) : new Date().getFullYear();
        if (!due) warnings.push("No due date — using the standard BIR deadline");
        const payable = num(v(c.pay)), remitted = num(v(c.rem));
        if (remitted && !date(v(c.pd))) warnings.push("Amount remitted but no payment date");
        out.vat.push({ sheet: "vat", row: r, ref: `VAT Payment Tracker!${r}`, errors, warnings,
          data: { year, quarter, dueDate: due ?? vatDueDate(year, quarter), payable: cents(payable), remitted: cents(remitted), paymentDate: date(v(c.pd)), notes: str(v(c.notes)) } });
      }
    }
  }

  // ---------------- Accounting fees
  const af = sheet("Accounting Fee Ledger");
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  if (af) {
    const hr = findHeaderRow(af, "Month", 20);
    const year = opts.feeYear ?? inferYear(out);
    if (hr) {
      const h = headerMap(af, hr);
      const c = { m: col(h, "month") ?? 1, fee: col(h, "fee amount") ?? 3, paid: col(h, "paid") ?? 4, pd: col(h, "payment date") ?? 5, notes: col(h, "notes") ?? 6 };
      for (let r = hr + 1; r <= Math.min(af.rowCount, hr + 14); r++) {
        const row = af.getRow(r); const v = (i: number) => row.getCell(i).value;
        const mName = (str(v(c.m)) ?? "").toLowerCase(); const mi = MONTHS.indexOf(mName); if (mi < 0) continue;
        const fee = num(v(c.fee)); const paid = /^y/i.test(str(v(c.paid)) ?? "");
        const errors: string[] = [], warnings: string[] = [];
        if (paid && fee === null) errors.push("Marked paid but no fee amount");
        if (paid && !date(v(c.pd))) warnings.push("Paid but no payment date in the workbook");
        out.fees.push({ sheet: "fees", row: r, ref: `Accounting Fee Ledger!${r}`, errors, warnings,
          data: { year, month: mi + 1, feeAmount: cents(fee), paid, paymentDate: date(v(c.pd)), notes: str(v(c.notes)) } });
      }
      out.notes.push({ level: "info", text: `Accounting fees are imported for the year ${year} (the ledger does not state a year).` });
    }
  }

  // ---------------- Odometer Log (three side-by-side blocks) + readings from the Expense Log
  const ol = sheet("Odometer Log");
  if (ol) {
    const blocks: { vehicle: OdometerData["vehicle"]; dateCol: number; readCol: number }[] = [];
    ol.getRow(1).eachCell((cell, colNo) => {
      const s = str(cell.value); const mm = s?.match(/vehicle:\s*(NFS|NEP|NIG)/i);
      if (mm) blocks.push({ vehicle: mm[1].toUpperCase() as OdometerData["vehicle"], dateCol: colNo, readCol: colNo + 1 });
    });
    for (const b of blocks) {
      for (let r = 3; r <= ol.rowCount; r++) {
        const row = ol.getRow(r);
        const d = date(row.getCell(b.dateCol).value); const reading = num(row.getCell(b.readCol).value);
        if (!d) continue;
        const warnings: string[] = [];
        if (reading === null) warnings.push("Fuel-up with no odometer captured — imported as a missing reading");
        out.odometer.push({ sheet: "odometer", row: r, ref: `Odometer Log!${b.vehicle}${r}`, errors: [], warnings, data: { vehicle: b.vehicle, date: d, reading: reading === null ? null : Math.round(reading), notes: null } });
      }
    }
  }
  for (const x of out.expenses) {
    if (x.data.odometer === null || x.data.vehicle === "SHARED" || x.errors.length) continue;
    const same = out.odometer.find((o) => o.data.date === x.data.date && o.data.reading === x.data.odometer);
    if (same && same.data.vehicle === x.data.vehicle) continue; // already in the Odometer Log
    if (same) {
      x.warnings.push(`Odometer ${x.data.odometer} km is logged under ${same.data.vehicle} in the Odometer Log (corrected there) — not added again under ${x.data.vehicle}`);
      continue;
    }
    out.odometer.push({ sheet: "odometer", row: x.row, ref: `Expense Log!H${x.row}`, errors: [], warnings: ["From the Expense Log odometer column (not in the Odometer Log sheet)"],
      data: { vehicle: x.data.vehicle as OdometerData["vehicle"], date: x.data.date, reading: x.data.odometer, notes: "From Expense Log", fromExpenseRef: x.ref } });
  }

  // ---------------- cached workbook figures for reconciliation
  const ms = sheet("Monthly Summary");
  if (ms) ms.eachRow((row) => { if (/^total expenses/i.test(str(row.getCell(1).value) ?? "")) { let last: unknown = null; row.eachCell((c) => { const r = formulaResult(c.value); if (typeof r === "number") last = r; }); out.workbookTotals.monthlySummaryTotal = last as number | null; } });
  const present = SUMMARY_SHEETS.filter((s) => sheet(s));
  if (present.length) out.notes.push({ level: "info", text: `${present.join(", ")}: summary sheets made of formulas — not imported. The system recalculates them from the imported transactions.` });
  return out;
}

function inferYear(p: ParsedWorkbook): number {
  const counts = new Map<number, number>();
  for (const e of p.expenses) if (e.data.date) counts.set(Number(e.data.date.slice(0, 4)), (counts.get(Number(e.data.date.slice(0, 4))) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? new Date().getFullYear();
}
