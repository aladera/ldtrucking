// Creates a realistic DEMONSTRATION data set (3 months). Every record is tagged
// source = DEMO and is only visible when Settings → Demo data → "Show demo data"
// is switched on; demo figures are never mixed into company totals.
// Remove it any time from Settings → Demo data → Delete all demo records.
import "./load-env";
import { eq, sql } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { centsToDb } from "../src/lib/money";
import { addDays, todayISO, startOfMonth, addMonths } from "../src/lib/dates";
import { vatDueDate } from "../src/lib/finance";

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a: number, b: number) => Math.round((a + rnd() * (b - a)) * 100); // centavos

async function main() {
  const [{ n }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from expenses where source='DEMO'`)).rows;
  if (Number(n) > 0) { console.log("Demo data already exists — delete it from Settings first to regenerate."); return; }
  await db.transaction(async (tx) => {
    const cats = await tx.select().from(schema.expenseCategories);
    const cat = (name: string) => cats.find((c) => c.name === name)!.id;
    const start = addMonths(startOfMonth(todayISO()), -3);
    const end = todayISO();
    const base = { source: "DEMO" as const };
    const exp: (typeof schema.expenses.$inferInsert)[] = [];
    const odo: (typeof schema.odometerReadings.$inferInsert)[] = [];
    const km: Record<string, number> = { NFS: 41200, NEP: 101500, NIG: 47800 };

    for (let d = start; d <= end; d = addDays(d, 1)) {
      const dow = new Date(d + "T00:00:00Z").getUTCDay();
      for (const v of ["NFS", "NEP", "NIG"] as const) {
        if (dow !== 0 && rnd() < 0.42) {
          km[v] += Math.round(250 + rnd() * 200);
          exp.push({ ...base, date: d, description: `Diesel – ${v}`, vehicle: v, categoryId: cat("Fuel"), originalCategory: `Fuel - ${v}`, amount: centsToDb(between(2400, 4200)), odometer: km[v], paymentMethod: "Fleet Card" });
          odo.push({ ...base, vehicle: v, date: d, reading: km[v], notes: "Demo" });
        }
      }
      if (rnd() < 0.08) {
        const v = (["NFS", "NEP", "NIG"] as const)[Math.floor(rnd() * 3)];
        exp.push({ ...base, date: d, description: ["Change oil & filter", "Brake pads", "Tire replacement", "Aircon repair"][Math.floor(rnd() * 4)] + ` – ${v}`, vehicle: v, categoryId: cat("Maintenance & Repairs"), amount: centsToDb(between(1500, 18000)), paymentMethod: "Cash" });
      }
      if (rnd() < 0.15) exp.push({ ...base, date: d, description: "Parking ticket", vehicle: "SHARED", categoryId: cat("Parking Fee"), amount: centsToDb(between(100, 600)), paymentMethod: "Cash" });
      const day = Number(d.slice(8));
      if (day === 15 || d === addDays(addMonths(startOfMonth(d), 1), -1)) {
        exp.push({ ...base, date: d, description: "Drivers salary", vehicle: "SHARED", categoryId: cat("Base Salary"), originalCategory: "Salary - Driver", amount: centsToDb(between(15000, 15600)), paymentMethod: "Cash" });
        exp.push({ ...base, date: d, description: "Helpers salary", vehicle: "SHARED", categoryId: cat("Base Salary"), originalCategory: "Salary - Helper", amount: centsToDb(between(14400, 14800)), paymentMethod: "Cash" });
        exp.push({ ...base, date: d, description: "Double trip – Driver", vehicle: "SHARED", categoryId: cat("Double Trip Pay"), amount: centsToDb(between(3500, 5500)), paymentMethod: "Cash" });
        exp.push({ ...base, date: d, description: "Overtime – Driver & Helper", vehicle: "SHARED", categoryId: cat("Overtime Pay"), amount: centsToDb(between(1200, 4000)), paymentMethod: "Cash" });
      }
      if (day === 2) { exp.push({ ...base, date: d, description: "Monthly amortization – NEP", vehicle: "NEP", categoryId: cat("Monthly Amortization"), amount: "21930.00", paymentMethod: "Check" }); exp.push({ ...base, date: d, description: "Monthly amortization – NIG", vehicle: "NIG", categoryId: cat("Monthly Amortization"), amount: "21457.00", paymentMethod: "Check" }); }
    }
    // one deliberately high expense so the "unusually high" flag can be demonstrated
    exp.push({ ...base, date: addDays(end, -10), description: "Transmission overhaul – NFS", vehicle: "NFS", categoryId: cat("Maintenance & Repairs"), amount: "68500.00", paymentMethod: "Check", remarks: "Demo: unusually high expense" });
    await tx.insert(schema.expenses).values(exp);
    await tx.insert(schema.odometerReadings).values(odo);

    // Bank account, collections and deposits
    const [acct] = await tx.insert(schema.bankAccounts).values({ name: "[DEMO] Operating Account", bankName: "Demo Bank", openingBalance: "350000.00", openingDate: start }).returning();
    let seq = 0;
    for (let m = start, i = 0; m <= end; m = addMonths(m, 1), i++) {
      for (const half of [1, 16]) {
        const ps = `${m.slice(0, 8)}${String(half).padStart(2, "0")}`;
        const pe = half === 1 ? `${m.slice(0, 8)}15` : addDays(addMonths(m, 1), -1);
        const collected = addDays(pe, 38);
        const gross = between(255000, 300000), tax = Math.round(gross * 0.02), net = gross - tax;
        const isCollected = collected <= end;
        const label = `${new Date(ps + "T00:00:00Z").toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${half} - ${Number(pe.slice(8))}`;
        const [ci] = await tx.insert(schema.cashIns).values({ ...base, client: "Demo Logistics Corp.", category: "CUSTOMER_BILLING", billingPeriod: label, periodStart: ps, periodEnd: pe,
          billedAmount: centsToDb(gross), grossAmount: isCollected ? centsToDb(gross) : "0", taxAmount: isCollected ? centsToDb(tax) : "0", netAmount: isCollected ? centsToDb(net) : "0",
          date: isCollected ? collected : null, expectedCollectionDate: addDays(pe, 45), referenceNo: isCollected ? `DEMO-CHK-${1000 + i * 2 + (half > 1 ? 1 : 0)}` : null, paymentMethod: "Check" }).returning();
        // deposit all but the most recent collection, so "collected, not yet deposited" can be seen
        if (isCollected && addDays(collected, 7) <= end) {
          await tx.insert(schema.bankTransactions).values({ ...base, bankAccountId: acct.id, date: addDays(collected, 1), sequence: ++seq, checkAmount: centsToDb(net), cashIn: centsToDb(net), description: `Deposit — billing ${label}`, cashInId: ci.id });
          await tx.update(schema.cashIns).set({ depositDate: addDays(collected, 1), bankAccountId: acct.id }).where(eq(schema.cashIns.id, ci.id));
        }
      }
    }
    // weekly budget releases from the bank and budget ledger
    let bseq = 0;
    for (let d = addDays(start, 4); d <= end; d = addDays(d, 7)) {
      await tx.insert(schema.bankTransactions).values({ ...base, bankAccountId: acct.id, date: d, sequence: ++seq, cashOut: "80000.00", description: `Budget allocation – week of ${d}` });
      await tx.insert(schema.budgetEntries).values({ ...base, date: d, type: "ALLOCATION", amount: "80000.00", dateCoverage: `${d} to ${addDays(d, 6)}`, sequence: ++bseq });
      const spent = exp.filter((e) => e.date >= addDays(d, -7) && e.date < d).reduce((a, e) => a + Math.round(Number(e.amount) * 100), 0);
      if (spent) await tx.insert(schema.budgetEntries).values({ ...base, date: d, type: "WEEKLY_EXPENSE", amount: centsToDb(spent), dateCoverage: `${addDays(d, -7)} to ${addDays(d, -1)}`, sequence: ++bseq });
    }
    const y = Number(end.slice(0, 4));
    await tx.insert(schema.vatPayments).values([1, 2, 3, 4].map((q) => ({ ...base, year: y, quarter: q, dueDate: vatDueDate(y, q),
      payable: q <= 2 ? centsToDb(between(140000, 190000)) : null, remitted: q === 1 ? null : null, notes: q === 1 ? "Demo: awaiting payment" : null })));
    await tx.insert(schema.accountingFees).values(Array.from({ length: 12 }, (_, i) => ({ ...base, year: y, month: i + 1, feeAmount: i < 9 ? "3700.00" : null, paid: i < 6, paymentDate: i < 6 ? `${y}-${String(i + 1).padStart(2, "0")}-28` : null })));
  });
  console.log("Demo data created: expenses, odometer readings, collections, bank ledger, budget, VAT and fees.");
  console.log("Switch to it in Settings → Demo data → Show demo data.");
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
