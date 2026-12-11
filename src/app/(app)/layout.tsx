import { redirect } from "next/navigation";
import { getCurrentUser, logout } from "@/lib/server/auth";
import { getSettings } from "@/lib/server/settings";
import { ROLE_LABELS, can } from "@/lib/permissions";
import { Sidebar } from "@/components/Sidebar";

export const dynamic = "force-dynamic";

async function logoutAction() {
  "use server";
  await logout();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const settings = await getSettings();
  return (
    <div className="min-h-screen">
      <Sidebar user={user} roleLabel={ROLE_LABELS[user.role]} logoutAction={logoutAction} perms={(["payroll", "employees"] as const).filter((p) => can(user.role, p))} />
      <div className="lg:pl-64">
        {settings.dataView === "demo" && (
          <div className="no-print bg-purple-700 px-4 py-2 text-center text-sm font-medium text-white">
            DEMO DATA VIEW — figures shown are sample records, not real company data. Switch back in Settings.
          </div>
        )}
        <main className="print-full mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
