// Session token (signed JWT in an httpOnly cookie). Edge-safe: used by middleware.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ldt_session";
export const SESSION_HOURS = 10;

export interface SessionPayload { sub: string; role: "ADMIN" | "FINANCE" | "ENCODER" | "VIEWER"; name: string; email: string }

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function signSession(p: SessionPayload): Promise<string> {
  return new SignJWT({ role: p.role, name: p.name, email: p.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(p.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return { sub: String(payload.sub), role: payload.role as SessionPayload["role"], name: String(payload.name), email: String(payload.email) };
  } catch {
    return null;
  }
}
