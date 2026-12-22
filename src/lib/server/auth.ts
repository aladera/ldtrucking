import { cache } from "react";
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SESSION_COOKIE, SESSION_HOURS, signSession, verifySession } from "@/lib/session";
import { can, type Permission, type Role } from "@/lib/permissions";

export interface CurrentUser { id: string; name: string; email: string; role: Role }

/** The signed-in user, re-checked against the database (deactivated users lose access immediately). */
/** Signed-in user, looked up once per request (layout, page and actions share it). */
export const getCurrentUser = cache(async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const u = await db.query.users.findFirst({ where: eq(schema.users.id, s.sub) });
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role };
});

/** For pages: redirect to login (or show forbidden) when not allowed. */
export async function requirePage(p: Permission = "view"): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (!can(u.role, p)) redirect("/forbidden");
  return u;
}

export class AuthError extends Error {}

/** For server actions / API routes: throw when not allowed. */
export async function requirePermission(p: Permission): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new AuthError("Your session has expired. Please sign in again.");
  if (!can(u.role, p)) throw new AuthError("You do not have permission to do this.");
  return u;
}

// Simple in-memory login throttle (per email + per process). Good enough for a
// single-instance deployment; use a shared store if you run several instances.
const attempts = new Map<string, { n: number; until: number }>();

export async function login(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = email.trim().toLowerCase();
  const a = attempts.get(key);
  if (a && a.until > Date.now()) return { ok: false, error: "Too many attempts. Try again in a few minutes." };

  const u = await db.query.users.findFirst({ where: eq(schema.users.email, key) });
  const ok = !!u && u.active && (await bcrypt.compare(password, u.passwordHash));
  if (!ok || !u) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
    return { ok: false, error: "Incorrect email or password." };
  }
  attempts.delete(key);
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, u.id));
  await db.insert(schema.auditLogs).values({ userId: u.id, userName: u.name, action: "LOGIN", entity: "user", entityId: u.id, summary: "Signed in" });
  const token = await signSession({ sub: u.id, role: u.role, name: u.name, email: u.email });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    maxAge: SESSION_HOURS * 3600,
  });
  return { ok: true };
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
