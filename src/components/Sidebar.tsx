"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  LayoutDashboard, ArrowDownToLine, Receipt, Landmark, PiggyBank, Truck, CalendarRange, FileBarChart,
  Percent, Calculator, Gauge, Settings, Menu, X, LogOut, Wallet, Users,
} from "lucide-react";

const NAV: { href: string; label: string; icon: typeof Users; needs?: string }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/cash-in", label: "Cash In", icon: ArrowDownToLine },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/bank", label: "Bank Cash Flow", icon: Landmark },
  { href: "/budget", label: "Budget Management", icon: PiggyBank },
  { href: "/vehicle-summary", label: "Vehicle Summary", icon: Truck },
  { href: "/monthly-summary", label: "Monthly Summary", icon: CalendarRange },
  { href: "/reports", label: "Reports", icon: FileBarChart },
  { href: "/vat", label: "VAT Tracker", icon: Percent },
  { href: "/accounting-fees", label: "Accounting Fees", icon: Calculator },
  { href: "/odometer", label: "Odometer Log", icon: Gauge },
  { href: "/employees", label: "Employees", icon: Users, needs: "employees" },
  { href: "/payroll", label: "Payroll", icon: Wallet, needs: "payroll" },
  { href: "/settings", label: "Settings & Users", icon: Settings },
];

export function Sidebar({ user, roleLabel, logoutAction, perms }: { user: { name: string; email: string }; roleLabel: string; logoutAction: () => Promise<void>; perms: string[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white"><Truck className="h-5 w-5" /></div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">Dumlan Trucking</p>
          <p className="text-xs text-slate-400">Financial Management</p>
        </div>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.filter((n) => !n.needs || perms.includes(n.needs)).map((n) => (
          <li key={n.href}>
            <Link href={n.href} onClick={() => setOpen(false)} aria-current={active(n.href) ? "page" : undefined}
              className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                active(n.href) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
              <n.icon className="h-4 w-4 shrink-0" />{n.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-white/10 px-4 py-4">
        <p className="truncate text-sm font-medium text-white">{user.name}</p>
        <p className="truncate text-xs text-slate-400">{roleLabel}</p>
        <form action={logoutAction} className="mt-3">
          <button className="flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white"><LogOut className="h-3.5 w-3.5" />Sign out</button>
        </form>
      </div>
    </nav>
  );

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-brand-900 px-4 py-3 lg:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold text-white"><Truck className="h-5 w-5" />Dumlan Trucking</span>
        <button onClick={() => setOpen(true)} className="text-white" aria-label="Open menu"><Menu className="h-6 w-6" /></button>
      </header>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 bg-brand-900 lg:block">{nav}</aside>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-brand-900 shadow-xl">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 text-slate-300" aria-label="Close menu"><X className="h-5 w-5" /></button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}
