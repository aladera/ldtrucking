"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import { Logo } from "./Logo";
import {
  LayoutDashboard, ArrowDownToLine, Receipt, Landmark, Truck, FileBarChart,
  Percent, Settings, Menu, X, LogOut, Wallet, Users,
} from "lucide-react";

// 9 menu items (Settings sits at the bottom, next to the user); related pages share one item and switch with tabs (see SectionTabs).
const NAV: { href: string; label: string; icon: typeof Users; needs?: string; also?: string[] }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/cash-in", label: "Cash In", icon: ArrowDownToLine },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/bank", label: "Bank & Budget", icon: Landmark, also: ["/budget"] },
  { href: "/vehicles", label: "Vehicles", icon: Truck, also: ["/odometer", "/vehicle-summary"] },
  { href: "/employees", label: "Employees", icon: Users, needs: "employees" },
  { href: "/payroll", label: "Payroll", icon: Wallet, needs: "payroll" },
  { href: "/vat", label: "Taxes & Fees", icon: Percent, also: ["/accounting-fees"] },
  { href: "/reports", label: "Reports", icon: FileBarChart, also: ["/monthly-summary"] },
];
const SETTINGS = { href: "/settings", label: "Settings & users", icon: Settings };

export function Sidebar({ user, roleLabel, logoutAction, perms }: { user: { name: string; email: string }; roleLabel: string; logoutAction: () => Promise<void>; perms: string[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const under = (href: string) => path === href || path.startsWith(href + "/");
  const active = (n: (typeof NAV)[number]) => (n.href === "/" ? path === "/" : under(n.href) || !!n.also?.some(under));

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 py-5">
        <Logo size={38} className="shrink-0 rounded-[9px] ring-1 ring-white/15" />
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">LD Trucking Services</p>
          <p className="text-xs text-slate-400">Expense &amp; Cash Flow Management</p>
        </div>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.filter((n) => !n.needs || perms.includes(n.needs)).map((n) => (
          <li key={n.href}>
            <Link href={n.href} onClick={() => setOpen(false)} aria-current={active(n) ? "page" : undefined}
              className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                active(n) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
              <n.icon className="h-4 w-4 shrink-0" />{n.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-white/10 px-3 pt-3">
        <Link href={SETTINGS.href} onClick={() => setOpen(false)} aria-current={under(SETTINGS.href) ? "page" : undefined}
          className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
            under(SETTINGS.href) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
          <SETTINGS.icon className="h-4 w-4 shrink-0" />{SETTINGS.label}
        </Link>
      </div>
      <div className="px-4 pb-4 pt-2">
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
        <span className="flex items-center gap-2 text-sm font-semibold text-white"><Logo size={26} />LD Trucking Services</span>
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
