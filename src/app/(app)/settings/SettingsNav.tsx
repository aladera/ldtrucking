"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/settings", label: "General" },
    ...(isAdmin ? [
      { href: "/settings/users", label: "Users & roles" },
      { href: "/settings/categories", label: "Expense categories" },
      { href: "/settings/import", label: "Excel import" },
      { href: "/settings/audit", label: "Audit trail" },
    ] : []),
  ];
  return (
    <nav className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map((i) => {
        const active = i.href === "/settings" ? path === "/settings" : path.startsWith(i.href);
        return <Link key={i.href} href={i.href} className={clsx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", active ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{i.label}</Link>;
      })}
    </nav>
  );
}
