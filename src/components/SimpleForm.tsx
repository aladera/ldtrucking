"use client";
// Generic, accessible record form driven by a field list. Used by most modules so
// every form behaves the same: inline field errors, values kept on error,
// duplicate confirmation, and redirect on success.
import { useActionState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { FormState } from "@/lib/server/action";
import { Field } from "./ui";
import { FormAlert, SubmitButton, useRedirectOnSuccess } from "./client";
import { AttachmentInput } from "./Attachments";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "date" | "money" | "number" | "select" | "checkbox" | "textarea" | "email" | "password" | "heading";
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  placeholder?: string;
  span?: 1 | 2 | 3;
  max?: number;
};

export function SimpleForm({
  action, fields, initial = {}, hidden = {}, submitLabel = "Save", cancelHref, attachments = false, columns = 3, compact = false,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  fields: FieldSpec[];
  initial?: Record<string, string | boolean | null | undefined>;
  hidden?: Record<string, string>;
  submitLabel?: string;
  cancelHref?: string;
  attachments?: boolean | string;
  columns?: 1 | 2 | 3 | 4;
  compact?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  useRedirectOnSuccess(state);
  const values: Record<string, string | boolean | null | undefined> = { ...initial, ...(state?.values ?? {}) };
  const fe = state?.fieldErrors ?? {};
  const grid = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[columns];
  const span = (s?: number) => (s === 3 ? "sm:col-span-2 lg:col-span-3" : s === 2 ? "sm:col-span-2" : "");
  const val = (n: string) => { const v = values[n]; return v === null || v === undefined || typeof v === "boolean" ? "" : v; };

  return (
    <form key={state?.values ? JSON.stringify(state.values) + (state.error ?? "") : "initial"} action={formAction} className={compact ? "space-y-3" : "space-y-5"}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <FormAlert state={state} />
      {state?.duplicates && state.duplicates.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          <p className="font-semibold">This looks like a duplicate of:</p>
          <ul className="ml-5 mt-1 list-disc">{state.duplicates.map((d) => <li key={d.id}>{d.label}</li>)}</ul>
          <label className="mt-2 flex items-center gap-2 font-medium"><input type="checkbox" name="confirmDuplicate" className="h-4 w-4" />It is not a duplicate — save anyway</label>
        </div>
      )}
      <div className={clsx("grid gap-4", grid)}>
        {fields.map((f) => {
          const common = { name: f.name, required: f.required, className: "input", "aria-invalid": !!fe[f.name] || undefined };
          let control: React.ReactNode;
          switch (f.type) {
            case "heading":
              return (
                <div key={f.name} className="col-span-full -mb-1 border-b border-slate-100 pb-1 pt-2 first:pt-0">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{f.label}</h3>
                  {f.hint && <p className="mt-0.5 text-xs text-slate-400">{f.hint}</p>}
                </div>
              );
            case "select":
              control = <select {...common} defaultValue={val(f.name)}>{!f.required && <option value="">—</option>}{f.required && <option value="">Select…</option>}{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
              break;
            case "checkbox":
              return (
                <label key={f.name} className={clsx("flex items-center gap-2 self-end pb-2 text-sm font-medium text-slate-700", span(f.span))}>
                  <input type="checkbox" name={f.name} defaultChecked={values[f.name] === true || values[f.name] === "on" || values[f.name] === "true"} className="h-4 w-4 rounded" />{f.label}
                </label>
              );
            case "textarea":
              control = <textarea {...common} rows={2} defaultValue={val(f.name)} maxLength={f.max ?? 2000} />;
              break;
            case "money":
              control = <input {...common} defaultValue={val(f.name)} inputMode="decimal" placeholder={f.placeholder ?? "0.00"} className="input text-right" />;
              break;
            default:
              control = <input {...common} type={f.type === "number" ? "text" : f.type ?? "text"} inputMode={f.type === "number" ? "numeric" : undefined} defaultValue={val(f.name)} placeholder={f.placeholder} maxLength={f.max} autoComplete={f.type === "password" ? "new-password" : undefined} />;
          }
          return <Field key={f.name} label={`${f.label}${f.required ? " *" : ""}`} error={fe[f.name]} hint={f.hint} className={span(f.span)}>{control}</Field>;
        })}
        {attachments && <div className="sm:col-span-2 lg:col-span-3"><AttachmentInput label={typeof attachments === "string" ? attachments : undefined} /></div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{submitLabel}</SubmitButton>
        {cancelHref && <Link href={cancelHref} className="btn-ghost">Cancel</Link>}
      </div>
    </form>
  );
}

