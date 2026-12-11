"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

const ITEMS = [
  { href: "/payroll", label: "Pay runs" },
  { href: "/payroll/employees", label: "Pay rates" },
  { href: "/payroll/loans", label: "Loans & cash advances" },
  { href: "/payroll/remittances", label: "Contributions & remittances" },
  { href: "/payroll/year-end", label: "13th month & year-end" },
  { href: "/payroll/rates", label: "Rates" },
];

export function PayrollNav() {
  const path = usePathname();
  const active = (h: string) => (h === "/payroll" ? path === "/payroll" || /^\/payroll\/[a-z0-9]{24}$/.test(path) : path.startsWith(h));
  return (
    <nav className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className={clsx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", active(i.href) ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{i.label}</Link>
      ))}
    </nav>
  );
}
