import { requirePage } from "@/lib/server/auth";

export default async function EmployeesLayout({ children }: { children: React.ReactNode }) {
  await requirePage("employees");
  return <>{children}</>;
}
