"use client";
import { useActionState } from "react";
import clsx from "clsx";
import { saveRunGridAction } from "../actions";
import { FormAlert, useRedirectOnSuccess } from "@/components/client";

export interface GridRow {
  id: string; name: string; position: string; vehicle: string; isMwe: boolean;
  daysWorked: string; trips: string; otHours: string; otherTaxable: string; otherNonTaxable: string; otherDeductions: string; remarks: string;
  basicPay: string; tripPay: string; otPay: string; thirteenth: string; gross: string; sss: string; phic: string; hdmf: string; tax: string; loans: string; net: string; netNegative: boolean;
}

const INPUTS: [keyof GridRow, string, string][] = [
  ["daysWorked", "Days", "w-16"], ["trips", "Trips", "w-14"], ["otHours", "OT hrs", "w-16"],
  ["otherTaxable", "Other pay", "w-24"], ["otherNonTaxable", "Non-taxable", "w-24"], ["otherDeductions", "Other ded.", "w-24"],
];

export function RunGrid({ runId, rows, editable }: { runId: string; rows: GridRow[]; editable: boolean }) {
  const [state, action, pending] = useActionState(saveRunGridAction, undefined);
  useRedirectOnSuccess(state);
  const fe = state?.fieldErrors ?? {};
  const v = (k: string, d: string) => state?.values?.[k] ?? d;
  return (
    <form action={action} key={state?.values ? JSON.stringify(state.values) : "init"}>
      <input type="hidden" name="runId" value={runId} />
      <div className="px-4 pt-3"><FormAlert state={state} /></div>
      <div className="table-wrap">
        <table className="tbl text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-slate-50">Employee</th>
              {INPUTS.map(([, l]) => <th key={l} className="bg-brand-50 text-brand-700">{l}</th>)}
              {["Basic", "Trip pay", "OT pay", "13th mo.", "Gross", "SSS", "PhilHealth", "Pag-IBIG", "W/tax", "Loans/CA", "Net pay"].map((h) => <th key={h} className="text-right">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="sticky left-0 z-10 bg-white">
                  <input type="hidden" name="itemId" value={r.id} />
                  <div className="font-medium text-slate-800">{r.name}</div>
                  <div className="text-[11px] text-slate-500">{r.position} · {r.vehicle === "SHARED" ? "Shared" : r.vehicle}{r.isMwe ? " · MWE" : ""}</div>
                </td>
                {INPUTS.map(([k, l, w]) => {
                  const name = `${k}__${r.id}`;
                  return (
                    <td key={k} className="bg-brand-50/30">
                      {editable
                        ? <input name={name} aria-label={`${l} – ${r.name}`} defaultValue={v(name, String(r[k]))} inputMode="decimal"
                            className={clsx("input px-2 py-1 text-right text-xs", w, fe[name] && "border-expense-600 ring-1 ring-expense-600")} title={fe[name]} />
                        : <span className="block text-right tabular-nums">{String(r[k]) || "—"}</span>}
                    </td>
                  );
                })}
                {(["basicPay", "tripPay", "otPay", "thirteenth", "gross", "sss", "phic", "hdmf", "tax", "loans"] as const).map((k) => (
                  <td key={k} className={clsx("num", k === "gross" && "font-semibold")}>{r[k]}</td>
                ))}
                <td className={clsx("num font-semibold", r.netNegative ? "text-out" : "text-slate-900")}>{r.net}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {Object.keys(fe).length > 0 && <ul className="px-4 pt-2 text-xs text-expense-700">{Object.entries(fe).slice(0, 6).map(([k, m]) => <li key={k}>{rows.find((r) => k.endsWith(r.id))?.name}: {m}</li>)}</ul>}
      {editable && (
        <div className="no-print flex flex-wrap items-center gap-2 p-4">
          <button className="btn-primary" disabled={pending}>{pending ? "Calculating…" : "Save & recalculate"}</button>
          <button className="btn-secondary border-income-600 text-income-700" name="_finalize" value="1" disabled={pending}>Save & finalize pay run</button>
          <span className="text-xs text-slate-500">Finalizing locks the run and posts the payroll cost to Expenses. You can reopen it later if needed.</span>
        </div>
      )}
    </form>
  );
}
