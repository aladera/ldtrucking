"use client";
// Tabs that join related pages under one menu item (e.g. Bank & Budget, Vehicles).
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export const SECTIONS = {
  bank: [{ href: "/bank", label: "Bank cash flow" }, { href: "/budget", label: "Budget" }],
  vehicles: [{ href: "/vehicles", label: "Overview" }, { href: "/odometer", label: "Odometer log" }, { href: "/vehicle-summary", label: "Expense summary" }],
  taxes: [{ href: "/vat", label: "VAT" }, { href: "/accounting-fees", label: "Accounting fees" }],
  reports: [{ href: "/reports", label: "Reports" }, { href: "/monthly-summary", label: "Monthly summary" }],
} as const;

export function SectionTabs({ section }: { section: keyof typeof SECTIONS }) {
  const path = usePathname();
  return (
    <nav className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Section">
      {SECTIONS[section].map((t) => {
        const on = path === t.href || path.startsWith(t.href + "/");
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={clsx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", on ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
