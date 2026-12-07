import { requirePage } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { SettingsNav } from "./SettingsNav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  return (
    <>
      <PageHeader title="Settings & Users" />
      <SettingsNav isAdmin={can(user.role, "admin")} />
      {children}
    </>
  );
}
