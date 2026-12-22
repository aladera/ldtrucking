"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Trash2, Printer, Copy, Check } from "lucide-react";
import type { FormState } from "@/lib/server/action";

const PRESETS: [string, string][] = [["today", "Today"], ["week", "This Week"], ["month", "This Month"], ["quarter", "This Quarter"], ["ytd", "Year to Date"], ["all", "All Time"], ["custom", "Custom Range"]];

/** Date filter used on the dashboard and summaries. Writes ?range=&from=&to= to the URL. */
export function DateRangeFilter({ defaultPreset = "ytd" }: { defaultPreset?: string }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [preset, setPreset] = useState(params.get("range") ?? defaultPreset);
  const [from, setFrom] = useState(params.get("from") ?? "");
  const [to, setTo] = useState(params.get("to") ?? "");
  const [pending, start] = useTransition();
  const go = (p: string, f = from, t = to) => {
    const q = new URLSearchParams(params.toString());
    q.set("range", p);
    if (p === "custom") { if (f) q.set("from", f); if (t) q.set("to", t); } else { q.delete("from"); q.delete("to"); }
    q.delete("page");
    start(() => router.push(`${path}?${q.toString()}`));
  };
  return (
    <div className="no-print flex flex-wrap items-end gap-2">
      <label className="block">
        <span className="sr-only">Period</span>
        <select className="input w-auto" value={preset} onChange={(e) => { setPreset(e.target.value); if (e.target.value !== "custom") go(e.target.value); }}>
          {PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {preset === "custom" && (
        <>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <button className="btn-primary" onClick={() => go("custom")} disabled={!from || !to}>Apply</button>
        </>
      )}
      {pending && <span className="text-xs text-slate-500">Updating…</span>}
    </div>
  );
}

export function SubmitButton({ children, className = "btn-primary", pendingText = "Saving…" }: { children: React.ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending}>{pending ? pendingText : children}</button>;
}

export function FormAlert({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">{state.error}</div>;
  if (state.ok && state.message) return <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{state.message}</div>;
  return null;
}

/** Two-step inline delete confirmation (no browser pop-ups). */
export function DeleteButton({ action, id, label = "Delete", confirmText = "Delete this record?", small = true }: { action: (id: string) => Promise<FormState>; id: string; label?: string; confirmText?: string; small?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!asking) return (
    <button type="button" className={small ? "btn-ghost btn-sm text-expense-700" : "btn-danger"} onClick={() => setAsking(true)}>
      <Trash2 className="h-3.5 w-3.5" />{label}
    </button>
  );
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-medium text-slate-700">{confirmText}</span>
      <button type="button" className="btn-danger btn-sm" disabled={pending} onClick={() => start(async () => {
        const r = await action(id);
        if (r?.error) setError(r.error); else { setAsking(false); if (r?.redirectTo) router.push(r.redirectTo); else router.refresh(); }
      })}>{pending ? "Deleting…" : "Yes, delete"}</button>
      <button type="button" className="btn-secondary btn-sm" onClick={() => { setAsking(false); setError(null); }}>Cancel</button>
      {error && <span className="w-full text-expense-700">{error}</span>}
    </span>
  );
}

export function PrintButton() {
  return <button type="button" className="btn-secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</button>;
}

/** Runs router.push after a successful form action that asks for a redirect. */
export function useRedirectOnSuccess(state: FormState) {
  const router = useRouter();
  useEffect(() => { if (state?.ok && state.redirectTo) router.push(state.redirectTo); }, [state, router]);
}

/** A small action button (e.g. mark cleared / move up) that calls a server action with an id. */
export function ActionButton({ action, args, children, className = "btn-ghost btn-sm", title }: { action: (...a: string[]) => Promise<FormState>; args: string[]; children: React.ReactNode; className?: string; title?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" title={title} aria-label={title} className={className} disabled={pending} onClick={() => start(async () => { const r = await action(...args); if (r?.error) alertInline(r.error); router.refresh(); })}>
      {children}
    </button>
  );
}
function alertInline(msg: string) { console.warn(msg); }

/** Copies a value (amount, employer number…) to the clipboard. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-ghost btn-sm" title={`Copy ${value}`}
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); } catch { const t = document.createElement("textarea"); t.value = value; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
        setDone(true); setTimeout(() => setDone(false), 1500);
      }}>
      {done ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : label}
    </button>
  );
}
