import { NextRequest } from "next/server";
import { getDb } from "../../../lib/db";
import { ApiError, failBody, jsonResponse, nowIso } from "../../../lib/http";
import { readSessionToken, verifySession, sessionCookieHeader, clearSessionCookieHeader } from "../../../lib/auth";
import { deniedResult, writeAudit } from "../../../lib/audit";
import { buildMeta } from "../../../lib/meta";
import { mapAudit, mapItem, mapLedger, mapUser } from "../../../lib/views";
import { activeRule } from "../../../lib/rules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 已有的基础功能：合成身份会话、元数据、本人登记与列表筛选、积分只读、接收方名录、基础审计。
// 待补齐的受理验收、照片、预约派单、匹配去向、置换、积分写入、争议与角色管理均尚未实现。

type Ctx = { db: any; user: any; segs: string[]; method: string; query: URLSearchParams; action: string; objectId: any; path: string; };

function auditFailure(db: any, ctx: Ctx, err: ApiError) {
  try {
    writeAudit(db, { actorId: ctx.user ? ctx.user.id : null, actorRole: ctx.user ? ctx.user.role : "anonymous", action: ctx.action, objectType: "api", objectId: ctx.objectId, itemId: null, before: null, after: { code: err.code, message: err.message, method: ctx.method, path: ctx.path }, requestId: null, result: deniedResult(err.status), createdAt: nowIso() });
  } catch (e) {}
}
function requireUser(ctx: Ctx): any { if (!ctx.user) throw new ApiError(401, "UNAUTHENTICATED", "请先以合成身份登录"); return ctx.user; }
function validateCreate(db: any, body: any) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const qty = Number(body.qty);
  const condition = String(body.condition || "");
  const intent = String(body.intent || "");
  const categoryId = String(body.categoryId || "");
  if (title.length < 2 || title.length > 60) throw new ApiError(422, "VALIDATION", "名称须为 2-60 个字");
  if (description.length > 500) throw new ApiError(422, "VALIDATION", "说明不得超过 500 字");
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new ApiError(422, "VALIDATION", "数量须为 1-20 的整数");
  if (!["NEW", "GOOD", "FAIR"].includes(condition)) throw new ApiError(422, "VALIDATION", "成色非法");
  if (!["DONATE", "EXCHANGE"].includes(intent)) throw new ApiError(422, "VALIDATION", "意向非法");
  const cat = db.prepare("SELECT * FROM categories WHERE id = ? AND allowed = 1").get(categoryId);
  if (!cat) throw new ApiError(422, "CATEGORY_NOT_ALLOWED", "只收目录内的旧物类别");
  return { title, description, qty, condition, intent, categoryId };
}

export async function GET(req: NextRequest, context: any) {
  const params = await context.params;
  const segs: string[] = params.path || [];
  const db = getDb();
  const ctx: Ctx = { db, user: null, segs, method: "GET", query: new URL(req.url).searchParams, action: "unknown", objectId: segs[1] || null, path: "/api/" + segs.join("/") };
  try {
    const uid = verifySession(readSessionToken(req));
    if (uid) { const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(uid) as any; ctx.user = u || null; }
    if (segs.length === 1 && segs[0] === "meta") { ctx.action = "meta.read"; ctx.objectId = null; return jsonResponse(Object.assign({ ok: true }, buildMeta(db))); }
    if (segs.length === 1 && segs[0] === "session") { ctx.action = "session.read"; ctx.objectId = null; return jsonResponse({ ok: true, user: ctx.user ? mapUser(ctx.user) : null }); }
    if (segs.length === 1 && segs[0] === "rules") { ctx.action = "rules.read"; ctx.objectId = null; requireUser(ctx); return jsonResponse({ ok: true, rule: activeRule(db) }); }
    if (segs.length === 1 && segs[0] === "receivers") {
      ctx.action = "receivers.read"; ctx.objectId = null;
      requireUser(ctx);
      const rows = db.prepare("SELECT * FROM receivers ORDER BY id").all() as any[];
      return jsonResponse({ ok: true, receivers: rows.map((r: any) => {
        const used = Number((db.prepare("SELECT COUNT(*) AS n FROM receiver_assignments ra JOIN items i ON i.id = ra.item_id WHERE ra.receiver_id = ? AND i.status IN ('MATCHED','IN_TRANSIT','RECEIVED','DISPUTED')").get(r.id) as any).n);
        let cats: string[] = []; try { cats = JSON.parse(r.categories_json); } catch (e) {}
        return { id: r.id, name: r.name, categories: cats, quota: r.quota, used, remaining: Math.max(0, Number(r.quota) - used), active: !!r.active };
      }) });
    }
    if (segs.length === 1 && segs[0] === "items") {
      ctx.action = "items.read"; ctx.objectId = null;
      const user = requireUser(ctx);
      const where: string[] = []; const args: any[] = [];
      const category = ctx.query.get("category") ? String(ctx.query.get("category")) : "";
      if (user.role === "resident") { where.push("i.resident_id = ?"); args.push(user.id); }
      else if (user.role === "registrar" || user.role === "dispatcher") { where.push("i.site_id = ?"); args.push(user.site_id); }
      else if (user.role === "supervisor") { /* 全部 */ }
      else if (user.role === "receiver") { where.push("ra.receiver_id = ?"); args.push(user.receiver_id); }
      else throw new ApiError(403, "FORBIDDEN", "当前角色不能浏览物品列表");
      if (category) { where.push("i.category_id = ?"); args.push(category); }
      const sql = "SELECT i.* FROM items i LEFT JOIN receiver_assignments ra ON ra.item_id = i.id" + (where.length ? " WHERE " + where.join(" AND ") : "") + " ORDER BY i.created_at DESC, i.id DESC";
      const rows = db.prepare(sql).all(...args) as any[];
      const cats = db.prepare("SELECT * FROM categories").all() as any[];
      const catMap: Record<string, any> = {}; for (const c of cats) catMap[c.id] = c;
      return jsonResponse({ ok: true, items: rows.map((r: any) => Object.assign(mapItem(r), { categoryName: catMap[r.category_id]?.name || r.category_id })) });
    }
    if (segs.length === 2 && segs[0] === "items") {
      ctx.action = "item.read";
      const user = requireUser(ctx);
      const item = db.prepare("SELECT * FROM items WHERE id = ?").get(segs[1]) as any;
      if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "物品不存在");
      let allowed = false;
      if (user.role === "supervisor") allowed = true;
      else if (user.role === "resident") allowed = item.resident_id === user.id;
      else if (user.role === "registrar" || user.role === "dispatcher") allowed = user.site_id === item.site_id;
      else if (user.role === "receiver") { const ra = db.prepare("SELECT receiver_id FROM receiver_assignments WHERE item_id = ?").get(item.id) as any; allowed = !!ra && ra.receiver_id === user.receiver_id; }
      if (!allowed) throw new ApiError(403, "FORBIDDEN", "无权查看该物品");
      const cat = db.prepare("SELECT * FROM categories WHERE id = ?").get(item.category_id) as any;
      return jsonResponse({ ok: true, item: Object.assign(mapItem(item), { categoryName: cat ? cat.name : item.category_id }), photos: [], amendments: [], snapshotRow: null });
    }
    if (segs.length === 1 && segs[0] === "points") {
      ctx.action = "points.read"; ctx.objectId = null;
      const user = requireUser(ctx);
      const entries = (db.prepare("SELECT * FROM points_ledger WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(user.id) as any[]).map(mapLedger);
      const total = Number((db.prepare("SELECT COALESCE(SUM(delta), 0) AS s FROM points_ledger WHERE user_id = ?").get(user.id) as any).s);
      return jsonResponse({ ok: true, balance: total, entries, rule: activeRule(db) });
    }
    if (segs.length === 1 && segs[0] === "audit") {
      ctx.action = "audit.read"; ctx.objectId = null;
      const user = requireUser(ctx);
      if (user.role !== "supervisor") throw new ApiError(403, "FORBIDDEN", "只有主管可以查看审计");
      const limitRaw = Number(ctx.query.get("limit") || 200);
      const limit = Math.max(1, Math.min(500, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 200));
      const rows = db.prepare("SELECT * FROM audit ORDER BY id DESC LIMIT ?").all(limit) as any[];
      const total = Number((db.prepare("SELECT COUNT(*) AS n FROM audit").get() as any).n);
      return jsonResponse({ ok: true, audit: rows.map(mapAudit), total });
    }
    throw new ApiError(404, "NOT_FOUND", "接口不存在");
  } catch (e) {
    if (e instanceof ApiError) { auditFailure(db, ctx, e); return failBody(e.status, e.code, e.message); }
    console.error("[api] GET", ctx.path, e);
    return failBody(500, "INTERNAL_ERROR", "服务器内部错误");
  }
}

export async function POST(req: NextRequest, context: any) {
  const params = await context.params;
  const segs: string[] = params.path || [];
  const db = getDb();
  const ctx: Ctx = { db, user: null, segs, method: "POST", query: new URL(req.url).searchParams, action: "unknown", objectId: segs[1] || null, path: "/api/" + segs.join("/") };
  try {
    const uid = verifySession(readSessionToken(req));
    if (uid) { const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(uid) as any; ctx.user = u || null; }
    if (segs.length === 1 && segs[0] === "session") {
      ctx.action = "session.login"; ctx.objectId = null;
      const text = await req.text();
      let body: any = {}; try { body = text ? JSON.parse(text) : {}; } catch (e) { throw new ApiError(400, "BAD_BODY", "请求体须为合法 JSON"); }
      const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(String(body.userId || "")) as any;
      if (!u) throw new ApiError(422, "USER_NOT_FOUND", "合成身份不存在");
      writeAudit(db, { actorId: u.id, actorRole: u.role, action: "session.login", objectType: "session", objectId: u.id, result: "OK" });
      return jsonResponse({ ok: true, user: mapUser(u) }, 200, { "set-cookie": sessionCookieHeader(u.id) });
    }
    const user = requireUser(ctx);
    if (segs.length === 1 && segs[0] === "items") {
      ctx.action = "item.create"; ctx.objectId = null;
      if (user.role !== "resident") throw new ApiError(403, "FORBIDDEN", "仅居民可以登记物品");
      const text = await req.text();
      let body: any = {}; try { body = text ? JSON.parse(text) : {}; } catch (e) { throw new ApiError(400, "BAD_BODY", "请求体须为合法 JSON"); }
      const f = validateCreate(db, body);
      const now = nowIso(); const id = "IT_" + globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 14);
      db.prepare("INSERT INTO items (id, resident_id, site_id, category_id, title, qty, condition, intent, description, status, reject_reason, return_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'SUBMITTED', NULL, 0, ?, ?)").run(id, user.id, user.site_id, f.categoryId, f.title, f.qty, f.condition, f.intent, f.description, now, now);
      writeAudit(db, { actorId: user.id, actorRole: user.role, action: "item.create", objectType: "item", objectId: id, itemId: id, after: { status: "SUBMITTED", title: f.title }, result: "OK", createdAt: now });
      return jsonResponse({ ok: true, item: mapItem(db.prepare("SELECT * FROM items WHERE id = ?").get(id)) }, 201);
    }
    throw new ApiError(404, "NOT_FOUND", "接口不存在");
  } catch (e) {
    if (e instanceof ApiError) { auditFailure(db, ctx, e); return failBody(e.status, e.code, e.message); }
    console.error("[api] POST", ctx.path, e);
    return failBody(500, "INTERNAL_ERROR", "服务器内部错误");
  }
}

export async function DELETE(req: NextRequest, context: any) {
  const params = await context.params;
  const segs: string[] = params.path || [];
  if (segs.length === 1 && segs[0] === "session") return jsonResponse({ ok: true }, 200, { "set-cookie": clearSessionCookieHeader() });
  return failBody(404, "NOT_FOUND", "接口不存在");
}

export async function PATCH(req: NextRequest) { return failBody(404, "NOT_FOUND", "接口不存在"); }
export async function PUT(req: NextRequest) { return failBody(404, "NOT_FOUND", "接口不存在"); }
