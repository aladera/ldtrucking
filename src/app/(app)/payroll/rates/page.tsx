import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getSettings } from "@/lib/server/settings";
import { Card, Alert } from "@/components/ui";
import { SimpleForm } from "@/components/SimpleForm";
import { saveRatesAction } from "../actions";

export const metadata = { title: "Payroll rates" };

const fmt = (t: { over: number; base: number; rate: number }[]) => t.map((b) => `${b.over}, ${b.base}, ${b.rate}`).join("\n");

export default async function RatesPage() {
  const user = await requirePage("payroll");
  const r = (await getSettings()).payrollRates;
  const admin = can(user.role, "admin");
  const initial = {
    effectiveNote: r.effectiveNote,
    sssEeRate: String(r.sss.eeRate), sssErRate: String(r.sss.erRate), sssMinMsc: String(r.sss.minMsc), sssMaxMsc: String(r.sss.maxMsc), sssMscStep: String(r.sss.mscStep),
    sssEcLow: String(r.sss.ecLow), sssEcHigh: String(r.sss.ecHigh), sssEcThresholdMsc: String(r.sss.ecThresholdMsc),
    phicRate: String(r.philhealth.rate), phicFloor: String(r.philhealth.floor), phicCeiling: String(r.philhealth.ceiling),
    hdmfEeRateLow: String(r.pagibig.eeRateLow), hdmfEeRate: String(r.pagibig.eeRate), hdmfErRate: String(r.pagibig.erRate), hdmfLowThreshold: String(r.pagibig.lowThreshold), hdmfMaxFundSalary: String(r.pagibig.maxFundSalary),
    weeklyTax: fmt(r.weeklyTax), annualTax: fmt(r.annualTax), thirteenthMonthExempt: String(r.thirteenthMonthExempt), overtimeMultiplier: String(r.overtimeMultiplier), hoursPerDay: String(r.hoursPerDay),
  };
  const n = (name: string, label: string, hint?: string) => ({ name, label, type: "number" as const, required: true, hint });
  return (
    <div className="space-y-6">
      <Alert level="info">Rates in use: <strong>{r.effectiveNote}</strong>. When SSS, PhilHealth, Pag-IBIG or BIR publish new rates, an administrator updates them here. Rates are decimals (5% = 0.05) and peso amounts are plain numbers.</Alert>
      <Card title={admin ? "Contribution & tax rates" : "Contribution & tax rates (read-only — administrators can change them)"}>
        {admin ? (
          <SimpleForm action={saveRatesAction} columns={4} submitLabel="Save rates" initial={initial}
            fields={[
              { name: "effectiveNote", label: "Source / effective date", span: 3, required: true },
              n("sssEeRate", "SSS employee rate"), n("sssErRate", "SSS employer rate"), n("sssMinMsc", "SSS minimum MSC (₱)"), n("sssMaxMsc", "SSS maximum MSC (₱)"),
              n("sssMscStep", "SSS MSC step (₱)"), n("sssEcLow", "EC – low (₱)"), n("sssEcHigh", "EC – high (₱)"), n("sssEcThresholdMsc", "EC high from MSC (₱)"),
              n("phicRate", "PhilHealth total rate", "Split 50/50"), n("phicFloor", "PhilHealth floor (₱)"), n("phicCeiling", "PhilHealth ceiling (₱)"), n("thirteenthMonthExempt", "13th-month exemption (₱)"),
              n("hdmfEeRate", "Pag-IBIG employee rate"), n("hdmfEeRateLow", "Pag-IBIG EE rate (low pay)"), n("hdmfLowThreshold", "Low-pay threshold (₱)"), n("hdmfErRate", "Pag-IBIG employer rate"),
              n("hdmfMaxFundSalary", "Pag-IBIG max fund salary (₱)"), n("overtimeMultiplier", "Overtime multiplier", "1.25 = 125%"), n("hoursPerDay", "Hours per day"),
              { name: "weeklyTax", label: "BIR weekly withholding table", type: "textarea", span: 2, hint: "One bracket per line: over (₱), fixed tax (₱), rate" },
              { name: "annualTax", label: "BIR annual tax table", type: "textarea", span: 2, hint: "Used for year-end annualization" },
            ]} />
        ) : <pre className="overflow-x-auto text-xs">{JSON.stringify(r, null, 2)}</pre>}
      </Card>
      {admin && (
        <Card title="Restore defaults">
          <SimpleForm action={saveRatesAction} fields={[]} hidden={{ _reset: "1" }} submitLabel="Reset to built-in 2026 rates" />
        </Card>
      )}
    </div>
  );
}
