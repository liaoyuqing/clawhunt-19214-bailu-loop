import { ApiError, nowIso } from "../http";
import { writeAudit } from "../audit";

export function denied(status: number, code: string, message: string, details?: any): never {
  throw new ApiError(status, code, message, details);
}

export function auditOk(db: any, actor: any, action: string, objectType: string, objectId: any, itemId: any, before: any, after: any, requestId?: string) {
  writeAudit(db, {
    actorId: actor ? actor.id : null,
    actorRole: actor ? actor.role : null,
    action, objectType, objectId: objectId === undefined ? null : objectId,
    itemId: itemId === undefined ? null : itemId,
    before, after, requestId: requestId || null, result: "OK", createdAt: nowIso(),
  });
}

export function requireRole(actor: any, roles: string[]) {
  if (!roles.includes(actor.role)) denied(403, "FORBIDDEN", "当前角色无权执行该操作");
}

export function requireSite(actor: any, siteId: string) {
  if (actor.role === "supervisor") return;
  if (!actor.site_id || actor.site_id !== siteId) denied(403, "WRONG_SITE", "只能处理本站点的单据");
}

export function loadUser(db: any, id: string): any {
  const u = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(id) as any;
  if (!u) denied(404, "USER_NOT_FOUND", "用户不存在");
  return u;
}

export function loadItem(db: any, id: string): any {
  const it = db.prepare("SELECT * FROM items WHERE id = ?").get(id) as any;
  if (!it) denied(404, "ITEM_NOT_FOUND", "物品不存在");
  return it;
}

export function loadTask(db: any, id: string): any {
  const t = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as any;
  if (!t) denied(404, "TASK_NOT_FOUND", "取件任务不存在");
  return t;
}

export function loadAppointment(db: any, id: string): any {
  const a = db.prepare("SELECT * FROM appointments WHERE id = ?").get(id) as any;
  if (!a) denied(404, "APPOINTMENT_NOT_FOUND", "预约不存在");
  return a;
}

export function loadSnapshot(db: any, itemId: string): any {
  const row = db.prepare("SELECT snapshot_json FROM item_snapshots WHERE item_id = ?").get(itemId) as any;
  if (!row) return null;
  try { return JSON.parse(row.snapshot_json); } catch (e) { return null; }
}

export function snapshotRow(db: any, itemId: string): any {
  const row = db.prepare("SELECT snapshot_json, accepted_by, accepted_at FROM item_snapshots WHERE item_id = ?").get(itemId) as any;
  if (!row) return null;
  const parsed = JSON.parse(row.snapshot_json);
  return { itemId, snapshot: parsed, acceptedBy: row.accepted_by, acceptedAt: row.accepted_at };
}
