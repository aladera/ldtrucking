import { requirePage } from "@/lib/server/auth";
import { PayrollNav } from "./PayrollNav";

export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  await requirePage("payroll");
  return (
    <>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Payroll</h1>
        <p className="mt-1 text-sm text-slate-500">Weekly pay, SSS / PhilHealth / Pag-IBIG contributions, withholding tax, loans, 13th month — posted to Expenses when finalized.</p>
      </div>
      <PayrollNav />
      {children}
    </>
  );
}
