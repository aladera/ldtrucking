import { Paperclip } from "lucide-react";
import { DeleteButton } from "./client";
import type { FormState } from "@/lib/server/action";

export function AttachmentList({ items, canEdit, deleteAction }: { items: { id: string; fileName: string; size: number; mimeType: string }[]; canEdit: boolean; deleteAction: (id: string) => Promise<FormState> }) {
  if (!items.length) return <p className="text-sm text-slate-500">No attachments.</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {items.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
          <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener" className="flex items-center gap-2 text-brand-700 hover:underline">
            <Paperclip className="h-4 w-4" />{a.fileName}<span className="text-xs text-slate-400">({Math.ceil(a.size / 1024)} KB)</span>
          </a>
          {canEdit && <DeleteButton action={deleteAction} id={a.id} label="Remove" confirmText="Remove file?" />}
        </li>
      ))}
    </ul>
  );
}

export function AttachmentInput({ label = "Receipt / supporting document" }: { label?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input type="file" name="attachments" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
        className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100" />
      <span className="mt-1 block text-xs text-slate-500">JPG, PNG, WebP or PDF · up to 10 MB each</span>
    </label>
  );
}
