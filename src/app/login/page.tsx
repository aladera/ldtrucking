import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { getCurrentUser } from "@/lib/server/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 to-brand-700 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center text-white">
          <Logo size={60} className="mb-3 rounded-[14px] shadow-lg ring-1 ring-white/20" />
          <h1 className="text-xl font-semibold">LD Trucking Services</h1>
          <p className="text-sm text-brand-100">Expense &amp; Cash Flow Management</p>
        </div>
        <div className="card p-6"><LoginForm next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"} /></div>
      </div>
    </div>
  );
}
