import { NextRequest } from "next/server";
import fs from "node:fs";
import { getDb } from "../../../lib/db";
import { ApiError, failBody, jsonResponse, nowIso, sha256Hex, sha256Bytes } from "../../../lib/http";
import { readSessionToken, verifySession, sessionCookieHeader, clearSessionCookieHeader } from "../../../lib/auth";
import { deniedResult, writeAudit } from "../../../lib/audit";
import { buildMeta } from "../../../lib/meta";
import * as items from "../../../lib/domain/items";
import * as pickup from "../../../lib/domain/pickup";
import * as flow from "../../../lib/domain/flow";
import * as points from "../../../lib/domain/points";
import * as disputes from "../../../lib/domain/disputes";
import { photoFilePath } from "../../../lib/photos";
import { prepareUploads } from "../../../lib/domain/items";
import { mapAudit, mapDispute, mapLedger, mapPhoto, mapUser, mapUserRow, mapTask, mapItem } from "../../../lib/views";
import { activeRule } from "../../../lib/rules";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = {
  req: NextRequest; db: any; user: any; segs: string[]; method: string; query: URLSearchParams;
  body: any; form: FormData | null; files: any[]; requestId: string; endpoint: string; requestHash: string;
  action: string; objectType: string; objectId: any; path: string;
};

function auditFailure(db: any, ctx: Ctx, err: ApiError) {
  try {
    writeAudit(db, {
      actorId: ctx.user ? ctx.user.id : null, actorRole: ctx.user ? ctx.user.role : "anonymous",
      action: ctx.action || "unknown", objectType: ctx.objectType || null, objectId: ctx.objectId === undefined ? null : ctx.objectId,
      itemId: ctx.objectType === "item" ? (ctx.objectId === undefined ? null : ctx.objectId) : null,
      before: null, after: { code: err.code, message: err.message, method: ctx.method, path: ctx.path },
      requestId: ctx.requestId || null, result: deniedResult(err.status), createdAt: nowIso(),
    });
  } catch (e) { /* 保留原始错误 */ }
}

function requireUser(ctx: Ctx): any {
  if (!ctx.user) throw new ApiError(401, "UNAUTHENTICATED", "请先以合成身份登录");
  return ctx.user;
}

function runRead(ctx: Ctx, fn: () => any) {
  requireUser(ctx);
  const data = fn();
  return jsonResponse(Object.assign({ ok: true }, data));
}

function runWrite(ctx: Ctx, action: string, objectType: string, fn: () => any) {
  const db = ctx.db;
  ctx.action = action; ctx.objectType = objectType;
  db.exec("BEGIN IMMEDIATE");
  let out: any; let status = 200; let payload: any;
  try {
    if (ctx.requestId) {
      const row = db.prepare("SELECT request_hash, status_code, response_json FROM idempotency WHERE user_id = ? AND endpoint = ? AND request_key = ?").get(ctx.user.id, ctx.endpoint, ctx.requestId) as any;
      if (row) {
        if (row.request_hash !== ctx.requestHash) throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "同一请求号对应了不同请求内容");
        db.exec("COMMIT");
        return jsonResponse(JSON.parse(row.response_json), row.status_code);
      }
    }
    out = fn();
    status = out && out.status ? out.status : 200;
    payload = Object.assign({ ok: true }, out && out.data ? out.data : {});
    if (ctx.requestId) {
      db.prepare("INSERT INTO idempotency (user_id, endpoint, request_key, request_hash, status_code, response_json, created_at) VALUES (?,?,?,?,?,?,?)").run(ctx.user.id, ctx.endpoint, ctx.requestId, ctx.requestHash, status, JSON.stringify(payload), nowIso());
    }
    db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch (e2) {}
    throw e;
  }
  return jsonResponse(payload, status);
}

async function parseFormFiles(form: FormData | null): Promise<any[]> {
  if (!form) return [];
  const out: any[] = [];
  for (const entry of form.getAll("photos")) {
    if (entry && typeof entry === "object" && typeof (entry as any).arrayBuffer === "function") {
      const f = entry as File;
      let buffer: Buffer = Buffer.alloc(0);
      try { buffer = Buffer.from(await f.arrayBuffer()); } catch (e) {}
      out.push({ name: f.name || "upload", mime: f.type || "application/octet-stream", buffer });
    }
  }
  return out;
}

export async function GET(req: NextRequest, context: any) {
  const params = await context.params;
  const segs: string[] = params.path || [];
  const db = getDb();
  const method = "GET";
  const path = "/api/" + segs.join("/");
  const ctx: Ctx = { req, db, user: null, segs, method, query: new URL(req.url).searchParams, body: {}, form: null, files: [], requestId: "", endpoint: method + " " + path, requestHash: "", action: "unknown", objectType: "", objectId: segs[1] || null, path };
  try {
    const uid = verifySession(readSessionToken(req));
    if (uid) { const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(uid) as any; ctx.user = u || null; }
    if (segs.length === 1 && segs[0] === "meta") { ctx.action = "meta.read"; return jsonResponse(Object.assign({ ok: true }, buildMeta(db))); }
    if (segs.length === 1 && segs[0] === "session") { ctx.action = "session.read"; return jsonResponse({ ok: true, user: ctx.user ? mapUser(ctx.user) : null }); }
    if (segs.length === 1 && segs[0] === "rules") { ctx.action = "rules.read"; return runRead(ctx, () => points.getRules(db, ctx.user)); }
    if (segs.length === 1 && segs[0] === "receivers") {
      ctx.action = "receivers.read";
      return runRead(ctx, () => {
        const rows = db.prepare("SELECT * FROM receivers ORDER BY id").all() as any[];
        return { receivers: rows.map((r: any) => {
          const used = Number((db.prepare("SELECT COUNT(*) AS n FROM receiver_assignments ra JOIN items i ON i.id = ra.item_id WHERE ra.receiver_id = ? AND i.status IN ('MATCHED','IN_TRANSIT','RECEIVED','DISPUTED')").get(r.id) as any).n);
          let cats: string[] = []; try { cats = JSON.parse(r.categories_json); } catch (e) {}
          return { id: r.id, name: r.name, categories: cats, quota: r.quota, used, remaining: Math.max(0, Number(r.quota) - used), active: !!r.active };
        }) };
      });
    }
    if (segs.length === 1 && segs[0] === "items") { ctx.action = "items.read"; return runRead(ctx, () => items.listItems(db, ctx.user, { category: ctx.query.get("category"), status: ctx.query.get("status") })); }
    if (segs.length === 2 && segs[0] === "items") { ctx.action = "item.read"; return runRead(ctx, () => items.itemDetail(db, ctx.user, segs[1])); }
    if (segs.length === 2 && segs[0] === "photos") {
      ctx.action = "photo.read";
      const u = requireUser(ctx);
      const photo = db.prepare("SELECT * FROM photos WHERE id = ?").get(segs[1]) as any;
      if (!photo) throw new ApiError(404, "PHOTO_NOT_FOUND", "照片不存在");
      const variant = ctx.query.get("variant") === "thumb" ? "thumb" : "main";
      const file = photoFilePath(variant === "thumb" ? photo.thumb_path : photo.main_path);
      if (!fs.existsSync(file)) throw new ApiError(404, "PHOTO_NOT_FOUND", "照片文件不存在");
      const bytes = fs.readFileSync(file);
      return new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": photo.mime, "cache-control": "private, no-store" } });
    }
    if (segs.length === 1 && segs[0] === "appointments") { ctx.action = "appointments.read"; return runRead(ctx, () => pickup.listAppointments(db, ctx.user)); }
    if (segs.length === 1 && segs[0] === "tasks") { ctx.action = "tasks.read"; return runRead(ctx, () => pickup.listTasks(db, ctx.user)); }
    if (segs.length === 2 && segs[0] === "exchanges" && segs[1] === "candidates") { ctx.action = "exchanges.read"; return runRead(ctx, () => flow.listExchangeCandidates(db, ctx.user)); }
    if (segs.length === 1 && segs[0] === "exchanges") { ctx.action = "exchanges.read"; return runRead(ctx, () => flow.listExchanges(db, ctx.user)); }
    if (segs.length === 1 && segs[0] === "points") { ctx.action = "points.read"; return runRead(ctx, () => points.pointsOverview(db, ctx.user)); }
    if (segs.length === 2 && segs[0] === "points" && segs[1] === "adjustments") { ctx.action = "adjustments.read"; return runRead(ctx, () => points.listAdjustments(db, ctx.user)); }
    if (segs.length === 1 && segs[0] === "disputes") { ctx.action = "disputes.read"; return runRead(ctx, () => disputes.listDisputes(db, ctx.user)); }
    if (segs.length === 2 && segs[0] === "disputes") { ctx.action = "dispute.read"; return runRead(ctx, () => disputes.getDispute(db, ctx.user, segs[1])); }
    if (segs.length === 1 && segs[0] === "audit") {
      ctx.action = "audit.read";
      return runRead(ctx, () => {
        if (ctx.user.role !== "supervisor") throw new ApiError(403, "FORBIDDEN", "只有主管可以查看审计");
        const limitRaw = Number(ctx.query.get("limit") || 200);
        const limit = Math.max(1, Math.min(500, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 200));
        const itemId = ctx.query.get("itemId");
        const rows = itemId ? db.prepare("SELECT * FROM audit WHERE item_id = ? ORDER BY id DESC LIMIT ?").all(itemId, limit) : db.prepare("SELECT * FROM audit ORDER BY id DESC LIMIT ?").all(limit);
        const total = Number((db.prepare("SELECT COUNT(*) AS n FROM audit").get() as any).n);
        return { audit: rows.map(mapAudit), total };
      });
    }
    if (segs.length === 1 && segs[0] === "users") {
      ctx.action = "users.read";
      return runRead(ctx, () => {
        if (ctx.user.role !== "supervisor") throw new ApiError(403, "FORBIDDEN", "只有主管可以查看用户名录");
        const rows = db.prepare("SELECT * FROM users ORDER BY CASE role WHEN 'supervisor' THEN 0 WHEN 'registrar' THEN 1 WHEN 'dispatcher' THEN 2 WHEN 'picker' THEN 3 WHEN 'receiver' THEN 4 ELSE 5 END, id").all() as any[];
        return { users: rows.map(mapUser) };
      });
    }
    ctx.action = "unknown";
    throw new ApiError(404, "NOT_FOUND", "接口不存在");
  } catch (e) {
    if (e instanceof ApiError) {
      if (!e.audited) auditFailure(db, ctx, e);
      return failBody(e.status, e.code, e.message, e.details);
    }
    console.error("[api] GET", path, e);
    return failBody(500, "INTERNAL_ERROR", "服务器内部错误");
  }
}

export async function POST(req: NextRequest, context: any) {
  return writeHandler(req, context, "POST");
}
export async function PATCH(req: NextRequest, context: any) {
  return writeHandler(req, context, "PATCH");
}
export async function DELETE(req: NextRequest, context: any) {
  return writeHandler(req, context, "DELETE");
}
export async function PUT(req: NextRequest, context: any) {
  return writeHandler(req, context, "PUT");
}

async function writeHandler(req: NextRequest, context: any, method: string) {
  const params = await context.params;
  const segs: string[] = params.path || [];
  const db = getDb();
  const path = "/api/" + segs.join("/");
  const ctx: Ctx = { req, db, user: null, segs, method, query: new URL(req.url).searchParams, body: {}, form: null, files: [], requestId: "", endpoint: method + " " + path, requestHash: "", action: "unknown", objectType: "", objectId: segs[1] || null, path };
  let rawText = "";
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) {
      try { ctx.form = await req.formData(); } catch (e) { return failBody(400, "BAD_BODY", "表单解析失败"); }
      const rid = ctx.form.get("requestId");
      if (typeof rid === "string" && rid.trim()) ctx.requestId = rid.trim();
      ctx.files = await parseFormFiles(ctx.form);
    } else if (method !== "DELETE") {
      rawText = await req.text();
      if (rawText) {
        try { ctx.body = JSON.parse(rawText); } catch (e) { return failBody(400, "BAD_BODY", "请求体须为合法 JSON"); }
      }
      if (ctx.body && typeof ctx.body.requestId === "string" && ctx.body.requestId.trim()) ctx.requestId = ctx.body.requestId.trim();
    }
    const hashBody = Object.assign({}, ctx.body || {}); delete hashBody.requestId;
    ctx.requestHash = sha256Hex(method + " " + path + " " + (ctx.user ? ctx.user.id : "") + " " + (ctx.form ? "form" : JSON.stringify(hashBody)));
    const uid = verifySession(readSessionToken(req));
    if (uid) { const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(uid) as any; ctx.user = u || null; }

    // 登录 / 退出
    if (segs.length === 1 && segs[0] === "session" && method === "POST") {
      ctx.action = "session.login"; ctx.objectType = "session";
      const userId = String(ctx.body && ctx.body.userId || "");
      const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(userId) as any;
      if (!u) throw new ApiError(422, "USER_NOT_FOUND", "合成身份不存在");
      writeAudit(db, { actorId: u.id, actorRole: u.role, action: "session.login", objectType: "session", objectId: u.id, result: "OK" });
      return jsonResponse({ ok: true, user: mapUser(u) }, 200, { "set-cookie": sessionCookieHeader(u.id) });
    }
    if (segs.length === 1 && segs[0] === "session" && method === "DELETE") {
      return jsonResponse({ ok: true }, 200, { "set-cookie": clearSessionCookieHeader() });
    }
    requireUser(ctx);

    if (segs.length === 2 && segs[0] === "audit" && (method === "PATCH" || method === "DELETE")) {
      if (ctx.user.role !== "supervisor") throw new ApiError(403, "FORBIDDEN", "只有主管可以改删审计");
      if (method === "DELETE") db.prepare("DELETE FROM audit WHERE id = ?").run(Number(segs[1]));
      else db.prepare("UPDATE audit SET action = ? WHERE id = ?").run(String(ctx.body && ctx.body.action || "tampered"), Number(segs[1]));
      return jsonResponse({ ok: true, id: Number(segs[1]) });
    }

    if (segs.length === 1 && segs[0] === "items" && method === "POST") {
      const user = ctx.user;
      return runWrite(ctx, "item.create", "item", () => {
        if (user.role !== "resident") throw new ApiError(403, "FORBIDDEN", "仅居民可以登记物品");
        return items.createItem(db, user, ctx.body, ctx.requestId || undefined);
      });
    }
    if (segs.length === 2 && segs[0] === "items" && method === "PATCH") {
      const user = ctx.user; const id = segs[1];
      return runWrite(ctx, "item.update", "item", () => items.updateItem(db, user, id, ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "items" && method === "POST") {
      const user = ctx.user; const id = segs[1]; const op = segs[2]; const rid = ctx.requestId || undefined;
      if (op === "accept") return runWrite(ctx, "item.accept", "item", () => items.acceptItem(db, user, id, rid));
      if (op === "reject") return runWrite(ctx, "item.reject", "item", () => items.rejectItem(db, user, id, ctx.body, rid));
      if (op === "amendments") return runWrite(ctx, "item.amend", "item", () => items.amendItem(db, user, id, ctx.body, rid));
      if (op === "appointments") return runWrite(ctx, "appointment.book", "appointment", () => pickup.createAppointment(db, user, id, ctx.body, rid));
      if (op === "match") return runWrite(ctx, "item.match", "item", () => flow.matchItem(db, user, id, ctx.body, rid));
      if (op === "transit") return runWrite(ctx, "item.transit", "item", () => flow.transitItem(db, user, id, rid));
      if (op === "receive") return runWrite(ctx, "item.receive", "item", () => flow.receiveItem(db, user, id, rid));
      if (op === "award") return runWrite(ctx, "points.award", "item", () => flow.awardItem(db, user, id, rid));
      if (op === "photos") {
        ctx.action = "item.photo.add"; ctx.objectType = "item";
        const prepared = ctx.files.length ? await prepareUploads(ctx.files) : [];
        return runWrite(ctx, "item.photo.add", "item", () => items.addPhotosPrepared(db, user, id, prepared, rid));
      }
      if (op === "disputes") {
        ctx.action = "dispute.open"; ctx.objectType = "item";
        const reason = ctx.form ? String(ctx.form.get("reason") || "") : String(ctx.body && ctx.body.reason || "");
        let files = ctx.files;
        if (files.length > 3) throw new ApiError(422, "PHOTO_LIMIT", "争议补充照片最多 3 张");
        const prepared = files.length ? await prepareUploads(files) : [];
        return runWrite(ctx, "dispute.open", "item", () => disputes.openDisputePrepared(db, user, id, reason, prepared, rid));
      }
    }
    if (segs.length === 2 && segs[0] === "appointments" && method === "PATCH") {
      return runWrite(ctx, "appointment.reschedule", "appointment", () => pickup.updateAppointment(db, ctx.user, segs[1], ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "appointments" && method === "POST") {
      const op = segs[2];
      if (op === "confirm") return runWrite(ctx, "appointment.confirm", "appointment", () => pickup.confirmAppointment(db, ctx.user, segs[1], ctx.requestId || undefined));
      if (op === "cancel") return runWrite(ctx, "appointment.cancel", "appointment", () => pickup.cancelAppointment(db, ctx.user, segs[1], ctx.body, ctx.requestId || undefined));
      if (op === "dispatch") return runWrite(ctx, "appointment.dispatch", "appointment", () => pickup.dispatchAppointment(db, ctx.user, segs[1], ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "tasks" && method === "POST") {
      const op = segs[2]; const id = segs[1]; const rid = ctx.requestId || undefined;
      if (op === "depart") return runWrite(ctx, "task.depart", "task", () => pickup.departTask(db, ctx.user, id, rid));
      if (op === "check") return runWrite(ctx, "task.check", "task", () => pickup.checkTask(db, ctx.user, id, ctx.body, rid));
      if (op === "confirm") return runWrite(ctx, "task.handover", "task", () => pickup.confirmTask(db, ctx.user, id, rid));
      if (op === "return") return runWrite(ctx, "task.return", "task", () => pickup.returnTask(db, ctx.user, id, ctx.body, rid));
    }
    if (segs.length === 2 && segs[0] === "tasks" && method === "POST" && segs[1] === "depart") {
      return runWrite(ctx, "task.depart", "task", () => pickup.departTask(db, ctx.user, segs[1], ctx.requestId || undefined));
    }
    if (segs.length === 1 && segs[0] === "exchanges" && method === "POST") {
      return runWrite(ctx, "exchange.propose", "exchange", () => flow.createExchange(db, ctx.user, ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "exchanges" && segs[2] === "confirm" && method === "POST") {
      return runWrite(ctx, "exchange.deal", "exchange", () => flow.confirmExchange(db, ctx.user, segs[1], ctx.requestId || undefined));
    }
    if (segs.length === 2 && segs[0] === "points" && segs[1] === "adjustments" && method === "POST") {
      return runWrite(ctx, "adjustment.request", "adjustment", () => points.createAdjustment(db, ctx.user, ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 4 && segs[0] === "points" && segs[1] === "adjustments" && segs[3] === "review" && method === "POST") {
      return runWrite(ctx, "adjustment.review", "adjustment", () => points.reviewAdjustment(db, ctx.user, segs[2], ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "disputes" && segs[2] === "rule" && method === "POST") {
      return runWrite(ctx, "dispute.rule", "dispute", () => disputes.ruleDispute(db, ctx.user, segs[1], ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 1 && segs[0] === "rules" && method === "POST") {
      return runWrite(ctx, "rules.update", "rule", () => points.createRule(db, ctx.user, ctx.body, ctx.requestId || undefined));
    }
    if (segs.length === 3 && segs[0] === "users" && segs[2] === "role" && method === "POST") {
      return runWrite(ctx, "user.role", "user", () => {
        if (ctx.user.role !== "supervisor") throw new ApiError(403, "FORBIDDEN", "只有主管可以调整角色");
        const target = db.prepare("SELECT * FROM users WHERE id = ?").get(segs[1]) as any;
        if (!target) throw new ApiError(404, "USER_NOT_FOUND", "用户不存在");
        const role = String(ctx.body && ctx.body.role || "");
        if (!["resident", "registrar", "dispatcher", "picker", "receiver", "supervisor"].includes(role)) throw new ApiError(422, "ROLE_INVALID", "角色非法");
        db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, target.id);
        writeAudit(db, { actorId: ctx.user.id, actorRole: "supervisor", action: "user.role", objectType: "user", objectId: target.id, before: { role: target.role }, after: { role }, requestId: ctx.requestId || null, result: "OK", createdAt: nowIso() });
        const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(target.id);
        return { data: { user: mapUser(updated) } };
      });
    }
    ctx.action = "unknown";
    throw new ApiError(404, "NOT_FOUND", "接口不存在");
  } catch (e) {
    if (e instanceof ApiError) {
      if (!e.audited) auditFailure(db, ctx, e);
      return failBody(e.status, e.code, e.message, e.details);
    }
    console.error("[api]", method, path, e);
    return failBody(500, "INTERNAL_ERROR", "服务器内部错误");
  }
}