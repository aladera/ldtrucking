"use server";
import { redirect } from "next/navigation";
import { login } from "@/lib/server/auth";

export async function loginAction(_: { error?: string; email?: string } | undefined, fd: FormData) {
  const email = String(fd.get("email") ?? "");
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "/");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const r = await login(email, password);
  if (!r.ok) return { error: r.error, email };
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
