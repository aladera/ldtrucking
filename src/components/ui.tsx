import Link from "next/link";
import clsx from "clsx";
import { peso, type Cents } from "@/lib/money";
import { ChevronDown, ChevronUp, ChevronsUpDown, AlertTriangle, Info, XCircle } from "lucide-react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, bodyClass }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={clsx("card", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
          {actions}
        </div>
      )}
      <div className={clsx(bodyClass ?? "p-4")}>{children}</div>
    </section>
  );
}

type Tone = "in" | "out" | "neutral" | "warn";
export function KpiCard({ label, value, tone = "neutral", hint, warn, href }: { label: string; value: Cents | null; tone?: Tone; hint?: React.ReactNode; warn?: boolean; href?: string }) {
  const color = tone === "in" ? "text-income-700" : tone === "out" ? "text-expense-700" : value !== null && value < 0 ? "text-expense-700" : "text-slate-900";
  const bar = tone === "in" ? "bg-income-600" : tone === "out" ? "bg-expense-600" : "bg-slate-400";
  const body = (
    <div className={clsx("card relative overflow-hidden p-4 transition", href && "hover:border-brand-500/50 hover:shadow")}>
      <span className={clsx("absolute inset-y-0 left-0 w-1", warn ? "bg-amber-500" : bar)} />
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        {warn && <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-label="Needs attention" />}
      </div>
      <p className={clsx("mt-2 text-xl font-semibold tabular-nums sm:text-2xl", color)}>{peso(value)}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Money({ value, tone, className }: { value: Cents | null | undefined; tone?: "in" | "out" | "auto"; className?: string }) {
  if (value === null || value === undefined) return <span className="text-slate-400">—</span>;
  const c = tone === "in" ? "text-in" : tone === "out" ? "text-out" : tone === "auto" && value < 0 ? "text-out" : "";
  return <span className={clsx("tabular-nums", c, className)}>{peso(value)}</span>;
}

const BADGE: Record<string, string> = {
  green: "bg-income-50 text-income-700 ring-income-600/20",
  red: "bg-expense-50 text-expense-700 ring-expense-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  blue: "bg-brand-50 text-brand-700 ring-brand-600/20",
  gray: "bg-slate-100 text-slate-600 ring-slate-500/20",
  purple: "bg-purple-50 text-purple-700 ring-purple-600/20",
};
export function Badge({ color = "gray", children, title }: { color?: keyof typeof BADGE; children: React.ReactNode; title?: string }) {
  return <span title={title} className={clsx("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", BADGE[color])}>{children}</span>;
}

export function statusColor(s: string): keyof typeof BADGE {
  if (/^(Collected|Paid|Paid - Reconciled|OK|OK - first reading|Cleared)$/.test(s)) return "green";
  if (/Overdue|negative|Variance|Unpaid|over/i.test(s)) return "red";
  if (/Pending|Awaiting|Partially|CHECK|MISSING|due/i.test(s)) return "amber";
  return "gray";
}

export function SourceBadge({ source }: { source: string }) {
  if (source === "DEMO") return <Badge color="purple" title="Demonstration record — not real company data">DEMO</Badge>;
  if (source === "IMPORT") return <Badge color="blue" title="Imported from the Excel workbook">Imported</Badge>;
  return null;
}

export function Alert({ level = "info", children }: { level?: "info" | "warning" | "danger" | "success"; children: React.ReactNode }) {
  const styles = {
    info: "border-brand-100 bg-brand-50 text-brand-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    danger: "border-red-200 bg-red-50 text-red-900",
    success: "border-green-200 bg-green-50 text-green-900",
  }[level];
  const Icon = level === "danger" ? XCircle : level === "warning" ? AlertTriangle : Info;
  return (
    <div className={clsx("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", styles)} role={level === "danger" ? "alert" : "status"}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-12 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Builds a URL that keeps the current query string but changes some keys. */
export function withParams(base: string, params: Record<string, string | string[] | undefined>, changes: Record<string, string | number | undefined | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val) q.set(k, val);
  }
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined || v === null || v === "") q.delete(k); else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

export function SortHeader({ label, field, base, params, className, defaultDir = "desc" }: { label: string; field: string; base: string; params: Record<string, string | string[] | undefined>; className?: string; defaultDir?: "asc" | "desc" }) {
  const cur = (params.sort as string) ?? "date";
  const dir = (params.dir as string) ?? "desc";
  const active = cur === field;
  const next = active ? (dir === "asc" ? "desc" : "asc") : defaultDir;
  const Icon = !active ? ChevronsUpDown : dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th className={className} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link href={withParams(base, params, { sort: field, dir: next, page: null })} className="inline-flex items-center gap-1 hover:text-slate-800">
        {label}<Icon className="h-3.5 w-3.5" />
      </Link>
    </th>
  );
}

export function Pagination({ page, pages, total, base, params }: { page: number; pages: number; total: number; base: string; params: Record<string, string | string[] | undefined> }) {
  if (total === 0) return null;
  return (
    <div className="no-print flex items-center justify-between gap-2 px-4 py-3 text-sm text-slate-600">
      <span>{total.toLocaleString()} record{total === 1 ? "" : "s"} · page {page} of {pages}</span>
      <div className="flex gap-1">
        <Link aria-disabled={page <= 1} className={clsx("btn-secondary btn-sm", page <= 1 && "pointer-events-none opacity-40")} href={withParams(base, params, { page: page - 1 })}>Previous</Link>
        <Link aria-disabled={page >= pages} className={clsx("btn-secondary btn-sm", page >= pages && "pointer-events-none opacity-40")} href={withParams(base, params, { page: page + 1 })}>Next</Link>
      </div>
    </div>
  );
}

export function Field({ label, error, children, hint, className }: { label: string; error?: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-medium text-expense-700">{error}</span>}
    </label>
  );
}
