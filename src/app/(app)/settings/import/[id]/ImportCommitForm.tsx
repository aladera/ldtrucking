"use client";
import { useActionState } from "react";
import { commitImportAction } from "../actions";
import { FormAlert, SubmitButton, useRedirectOnSuccess } from "@/components/client";

export function ImportCommitForm({ batchId, sheets }: { batchId: string; sheets: { key: string; label: string }[] }) {
  const [state, action] = useActionState(commitImportAction, undefined);
  useRedirectOnSuccess(state);
  if (!sheets.length) return <p className="text-sm text-slate-500">There is nothing new to import — every row is either already in the system or has an error.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="batchId" value={batchId} />
      <FormAlert state={state} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {sheets.map((s) => <label key={s.key} className="flex items-center gap-2 text-sm"><input type="checkbox" name="sheets" value={s.key} defaultChecked className="h-4 w-4" />{s.label}</label>)}
      </div>
      <p className="text-xs text-slate-500">Rows with errors and rows already in the system are skipped. Historical dates and amounts are kept exactly as in the workbook; imported records are marked “Imported”.</p>
      <SubmitButton pendingText="Importing…">Import selected sheets</SubmitButton>
    </form>
  );
}
