"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { saveExpenseAction } from "./actions";
import { Field } from "@/components/ui";
import { FormAlert, SubmitButton, useRedirectOnSuccess } from "@/components/client";
import { AttachmentInput } from "@/components/Attachments";

export interface ExpenseFormValues {
  id?: string; date: string; description: string; vehicle: string; categoryId: string; originalCategory: string;
  amount: string; odometer: string; liters?: string; paymentMethod: string; referenceNo: string; remarks: string;
}

/** Odometer readings on file, for the live "previous reading / distance / km/L" preview on fuel expenses. */
export type FormReading = { vehicle: string; date: string; reading: number; ref: string | null };

const num = (s: string | undefined) => { const n = Number(String(s ?? "").replace(/,/g, "")); return s && Number.isFinite(n) ? n : null; };

export function ExpenseForm({ initial, categories, paymentMethods, readings = [] }: { initial: ExpenseFormValues; categories: { id: string; name: string; active: boolean }[]; paymentMethods: string[]; readings?: FormReading[] }) {
  const [state, action] = useActionState(saveExpenseAction, undefined);
  useRedirectOnSuccess(state);
  const v = { ...initial, ...(state?.values ?? {}) } as ExpenseFormValues;
  const fe = state?.fieldErrors ?? {};
  // Watched values: the fuel section shows for Fuel, and its preview follows what is typed.
  const [w, setW] = useState({ date: v.date, vehicle: v.vehicle, categoryId: v.categoryId, odometer: v.odometer, liters: v.liters ?? "", amount: v.amount });
  const [seenKey, setSeenKey] = useState(state);
  if (seenKey !== state) { setSeenKey(state); setW({ date: v.date, vehicle: v.vehicle, categoryId: v.categoryId, odometer: v.odometer, liters: v.liters ?? "", amount: v.amount }); }
  const fuelId = categories.find((c) => c.name === "Fuel")?.id;
  const isFuel = !!fuelId && w.categoryId === fuelId && w.vehicle !== "" && w.vehicle !== "SHARED";
  const ownRef = initial.id ? `exp:${initial.id}` : null;
  const prev = readings.filter((r) => r.vehicle === w.vehicle && r.date <= (w.date || "9999") && r.ref !== ownRef).sort((a, b) => b.reading - a.reading)[0];
  const odo = num(w.odometer), liters = num(w.liters), amt = num(w.amount);
  const km = prev && odo !== null ? odo - prev.reading : null;
  const kml = km !== null && km > 0 && liters ? km / liters : null;
  const lower = km !== null && km < 0;
  const watch = (e: React.FormEvent<HTMLFormElement>) => {
    const t = e.target as HTMLInputElement;
    if (t.name in w) setW((x) => ({ ...x, [t.name]: t.value }));
  };
  return (
    <form key={state?.values ? JSON.stringify(state.values) + (state.error ?? "") : "initial"} action={action} onChange={watch} className="space-y-5" encType="multipart/form-data">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Transaction date *" error={fe.date}><input type="date" name="date" defaultValue={v.date} required className="input" /></Field>
        <Field label="Vehicle assignment *" error={fe.vehicle}>
          <select name="vehicle" defaultValue={v.vehicle} required className="input">
            <option value="">Select…</option>
            <option value="NFS">NFS</option><option value="NEP">NEP</option><option value="NIG">NIG</option>
            <option value="SHARED">Shared/Company-wide</option>
          </select>
        </Field>
        <Field label="Expense category *" error={fe.categoryId}>
          <select name="categoryId" defaultValue={v.categoryId} required className="input">
            <option value="">Select…</option>
            {categories.filter((c) => c.active || c.id === initial.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}{!c.active ? " (inactive)" : ""}</option>)}
          </select>
        </Field>
        <Field label="Description *" error={fe.description} className="sm:col-span-2"><input name="description" defaultValue={v.description} required maxLength={300} className="input" placeholder="e.g. Diesel – NFS" /></Field>
        <Field label="Amount (PHP) *" error={fe.amount}><input name="amount" defaultValue={v.amount} required inputMode="decimal" className="input text-right" placeholder="0.00" /></Field>
        <Field label="Original expense description" error={fe.originalCategory} hint="The label used in the source record, e.g. “Fuel - NFS”"><input name="originalCategory" defaultValue={v.originalCategory} maxLength={120} className="input" /></Field>
        {isFuel ? (
          <fieldset className="rounded-xl border border-brand-100 bg-brand-50/60 p-4 sm:col-span-2 lg:col-span-3">
            <legend className="px-1 text-sm font-semibold text-brand-700">Fuel details — saved to Vehicles automatically</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={`Odometer reading (km)${initial.id ? "" : " *"}`} error={fe.odometer}><input name="odometer" defaultValue={v.odometer} inputMode="numeric" className="input bg-white text-right" required={!initial.id} /></Field>
              <Field label={`Liters${initial.id ? "" : " *"}`} error={fe.liters}><input name="liters" defaultValue={v.liters ?? ""} inputMode="decimal" className="input bg-white text-right" required={!initial.id} placeholder="0.0" /></Field>
              <div><span className="label">Price per liter</span><div className="input flex items-center justify-end border-dashed bg-white/60 text-slate-600">{amt && liters ? `₱${(amt / liters).toFixed(2)}` : "—"} <span className="ml-1 text-xs text-slate-500">(auto)</span></div></div>
            </div>
            <div className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-slate-500">Previous reading ({w.vehicle})</p><p className="font-semibold">{prev ? <>{prev.reading.toLocaleString()} km <span className="text-xs font-normal text-slate-500">· {prev.date}</span></> : "None yet"}</p></div>
              <div><p className="text-xs text-slate-500">Distance since then</p><p className={"font-semibold " + (lower ? "text-amber-700" : "")}>{km === null ? "—" : lower ? "Lower than before" : `${km.toLocaleString()} km`}</p></div>
              <div><p className="text-xs text-slate-500">Efficiency</p><p className="font-semibold">{kml !== null ? `${kml.toFixed(2)} km/L` : "—"}</p></div>
            </div>
            {(lower || fe.odometer?.startsWith("Lower")) && (
              <label className="mt-3 flex items-center gap-2 text-sm text-amber-900"><input type="checkbox" name="confirmOdometer" className="h-4 w-4" /> Reading is correct (e.g. the odometer was replaced or reset)</label>
            )}
          </fieldset>
        ) : (
          <>
            <input type="hidden" name="liters" value={v.liters ?? ""} />
            <Field label="Odometer reading (km)" error={fe.odometer} hint="Optional — feeds the Odometer Log"><input name="odometer" defaultValue={v.odometer} inputMode="numeric" className="input" /></Field>
          </>
        )}
        <Field label="Payment method" error={fe.paymentMethod}>
          <select name="paymentMethod" defaultValue={v.paymentMethod} className="input">
            <option value="">—</option>
            {[...new Set([...paymentMethods, ...(v.paymentMethod ? [v.paymentMethod] : [])])].map((p) => <option key={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Reference number" error={fe.referenceNo}><input name="referenceNo" defaultValue={v.referenceNo} maxLength={80} className="input" placeholder="OR / receipt no." /></Field>
        <Field label="Remarks" error={fe.remarks} className="sm:col-span-2 lg:col-span-3"><textarea name="remarks" defaultValue={v.remarks} rows={2} className="input" /></Field>
        <div className="sm:col-span-2 lg:col-span-3"><AttachmentInput /></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{initial.id ? "Save changes" : "Save expense"}</SubmitButton>
        {!initial.id && <button type="submit" name="_saveAndNew" value="1" className="btn-secondary">Save &amp; add another</button>}
        <Link href="/expenses" className="btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}
