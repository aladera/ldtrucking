"use client";
import { useActionState } from "react";
import { uploadWorkbookAction } from "./actions";
import { FormAlert, SubmitButton, useRedirectOnSuccess } from "@/components/client";

export function UploadForm({ defaultYear }: { defaultYear: number }) {
  const [state, action] = useActionState(uploadWorkbookAction, undefined);
  useRedirectOnSuccess(state);
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block sm:col-span-2"><span className="label">Workbook (.xlsx) *</span>
          <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-medium file:text-brand-700" /></label>
        <label className="block"><span className="label">Year for the accounting fee ledger</span>
          <input name="feeYear" defaultValue={defaultYear} inputMode="numeric" className="input" /></label>
      </div>
      <SubmitButton pendingText="Reading workbook…">Upload &amp; preview</SubmitButton>
      <p className="text-xs text-slate-500">Nothing is saved until you review the preview and confirm.</p>
    </form>
  );
}
