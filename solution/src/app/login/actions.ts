"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../lib/db";
import { SESSION_COOKIE, signSession } from "../../lib/auth";
import { writeAudit } from "../../lib/audit";

export async function signIn(formData: FormData) {
  const userId = String(formData.get("userId") || "");
  const db = getDb();
  const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(userId) as any;
  if (!u) redirect("/login?error=1");
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(u.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 3600 });
  writeAudit(db, { actorId: u.id, actorRole: u.role, action: "session.login", objectType: "session", objectId: u.id, result: "OK" });
  redirect("/");
}

export async function signOut() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  redirect("/login");
}
