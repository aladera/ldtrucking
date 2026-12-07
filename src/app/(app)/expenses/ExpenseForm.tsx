"use client";
import { useActionState } from "react";
import Link from "next/link";
import { saveExpenseAction } from "./actions";
import { Field } from "@/components/ui";
import { FormAlert, SubmitButton, useRedirectOnSuccess } from "@/components/client";
import { AttachmentInput } from "@/components/Attachments";

export interface ExpenseFormValues {
  id?: string; date: string; description: string; vehicle: string; categoryId: string; originalCategory: string;
  amount: string; odometer: string; paymentMethod: string; referenceNo: string; remarks: string;
}

export function ExpenseForm({ initial, categories, paymentMethods }: { initial: ExpenseFormValues; categories: { id: string; name: string; active: boolean }[]; paymentMethods: string[] }) {
  const [state, action] = useActionState(saveExpenseAction, undefined);
  useRedirectOnSuccess(state);
  const v = { ...initial, ...(state?.values ?? {}) } as ExpenseFormValues;
  const fe = state?.fieldErrors ?? {};
  return (
    <form key={state?.values ? JSON.stringify(state.values) + (state.error ?? "") : "initial"} action={action} className="space-y-5" encType="multipart/form-data">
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
        <Field label="Odometer reading (km)" error={fe.odometer} hint="Optional — feeds the Odometer Log"><input name="odometer" defaultValue={v.odometer} inputMode="numeric" className="input" /></Field>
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
