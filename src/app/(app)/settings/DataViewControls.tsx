"use client";
import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { setDataViewAction, deleteDemoDataAction } from "./actions";

export function DataViewControls({ view, demoCount }: { view: "company" | "demo"; demoCount: number }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  return (
    <div className="space-y-3 text-sm">
      <p>Currently showing: <strong>{view === "demo" ? "DEMO records only" : "Company records (manual + imported)"}</strong>. Demo records are never mixed into company figures.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" disabled={pending || demoCount === 0} onClick={() => start(async () => { await setDataViewAction(view === "demo" ? "company" : "demo"); router.refresh(); })}>
          {view === "demo" ? "Switch back to company data" : "Show demo data"}
        </button>
        {demoCount > 0 && (!confirm
          ? <button className="btn-ghost text-expense-700" onClick={() => setConfirm(true)}>Delete all demo records…</button>
          : <span className="inline-flex items-center gap-2"><span>Delete {demoCount} demo records?</span>
              <button className="btn-danger btn-sm" disabled={pending} onClick={() => start(async () => { await deleteDemoDataAction(); setConfirm(false); router.refresh(); })}>Yes, delete</button>
              <button className="btn-secondary btn-sm" onClick={() => setConfirm(false)}>Cancel</button></span>)}
      </div>
      {demoCount === 0 && <p className="text-xs text-slate-500">No demo records exist. Run <code className="rounded bg-slate-100 px-1">npm run db:seed:demo</code> on the server to create a realistic demo set.</p>}
    </div>
  );
}
