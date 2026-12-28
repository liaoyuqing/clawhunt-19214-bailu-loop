import { NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "bailu_uid";
const SECRET = process.env.BAILU_SESSION_SECRET || "bailu-synthetic-classroom-session-key";
const TTL_SECONDS = 12 * 3600;

export function signSession(userId: string, expSeconds?: number): string {
  const exp = expSeconds || Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = userId + "." + exp;
  const sig = createHmac("sha256", SECRET).update(payload).digest("hex");
  return payload + "." + sig;
}

export function verifySession(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
  const expect = createHmac("sha256", SECRET).update(userId + "." + expStr).digest("hex");
  if (sig.length !== expect.length) return null;
  try {
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  } catch (e) { return null; }
  return userId;
}

export function sessionCookieHeader(userId: string): string {
  const token = signSession(userId);
  return SESSION_COOKIE + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + TTL_SECONDS;
}

export function clearSessionCookieHeader(): string {
  return SESSION_COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
}

export function readSessionToken(req: NextRequest): string | null {
  try { return req.cookies.get(SESSION_COOKIE)?.value || null; } catch (e) { return null; }
}
