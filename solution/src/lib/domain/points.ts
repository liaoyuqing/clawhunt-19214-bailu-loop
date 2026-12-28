import { newId, nowIso, ApiError } from "../http";
import { auditOk, denied, loadUser, requireRole } from "./common";
import { mapAdjustment, mapLedger } from "../views";
import { activeRule, validateRulePatch } from "../rules";

export function balanceOf(db: any, userId: string): number {
  const row = db.prepare("SELECT balance FROM point_accounts WHERE user_id = ?").get(userId) as any;
  return row ? Number(row.balance) : 0;
}

export function balanceAdd(db: any, userId: string, delta: number, at?: string) {
  const now = at || nowIso();
  db.prepare("INSERT INTO point_accounts (user_id, balance, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET balance = balance + excluded.balance, updated_at = excluded.updated_at").run(userId, delta, now);
}

export function pointsOverview(db: any, actor: any) {
  const entries = (db.prepare("SELECT * FROM points_ledger WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(actor.id) as any[]).map(mapLedger);
  const total = Number((db.prepare("SELECT COALESCE(SUM(delta), 0) AS s FROM points_ledger WHERE user_id = ?").get(actor.id) as any).s);
  const rule = activeRule(db);
  return { balance: total, entries, rule, balanceFromAccount: balanceOf(db, actor.id) };
}

export function listAdjustments(db: any, actor: any) {
  requireRole(actor, ["supervisor"]);
  const rows = db.prepare("SELECT * FROM point_adjustments ORDER BY created_at DESC, id DESC").all() as any[];
  return { adjustments: rows.map(mapAdjustment) };
}

export function createAdjustment(db: any, actor: any, body: any, requestId?: string) {
  requireRole(actor, ["supervisor"]);
  const userId = String(body && body.userId || "");
  loadUser(db, userId);
  const delta = Number(body && body.delta);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 5000) denied(422, "VALIDATION", "调整分值须为非零整数且绝对值不超过 5000");
  const reason = String(body && body.reason || "").trim();
  if (reason.length < 4 || reason.length > 200) denied(422, "VALIDATION", "调整原因须为 4-200 个字");
  const now = nowIso(); const id = newId("ADJ");
  db.prepare("INSERT INTO point_adjustments (id, requested_by, user_id, delta, reason, status, created_at) VALUES (?,?,?,?,?, 'PENDING', ?)").run(id, actor.id, userId, delta, reason, now);
  const adj = db.prepare("SELECT * FROM point_adjustments WHERE id = ?").get(id) as any;
  auditOk(db, actor, "adjustment.request", "adjustment", id, null, null, { userId, delta, reason, status: "PENDING" }, requestId);
  return { status: 201, data: { adjustment: mapAdjustment(adj) } };
}

export function reviewAdjustment(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["supervisor"]);
  const adj = db.prepare("SELECT * FROM point_adjustments WHERE id = ?").get(id) as any;
  if (!adj) denied(404, "ADJUSTMENT_NOT_FOUND", "调整单不存在");
  if (adj.status !== "PENDING") denied(409, "ADJUSTMENT_CLOSED", "该调整单已复核");
  if (adj.requested_by === actor.id) denied(403, "SELF_REVIEW_FORBIDDEN", "调整须由另一名主管复核");
  const now = nowIso();
  const approve = !!(body && body.approve === true);
  if (!approve) {
    db.prepare("UPDATE point_adjustments SET status = 'REJECTED', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'PENDING'").run(actor.id, now, id);
    auditOk(db, actor, "adjustment.reject", "adjustment", id, null, { status: "PENDING" }, { status: "REJECTED" }, requestId);
    return { data: { adjustment: mapAdjustment(db.prepare("SELECT * FROM point_adjustments WHERE id = ?").get(id)) } };
  }
  const res = db.prepare("UPDATE point_adjustments SET status = 'APPROVED', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'PENDING'").run(actor.id, now, id);
  if (Number(res.changes) !== 1) denied(409, "ADJUSTMENT_CLOSED", "该调整单已复核");
  const ledgerId = newId("PL");
  db.prepare("INSERT INTO points_ledger (id, user_id, delta, kind, ref_type, ref_id, reason, rule_version, request_key, actor_id, created_at) VALUES (?,?,?, 'ADJUST', 'adjustment', ?, ?, NULL, ?, ?, ?)").run(ledgerId, adj.user_id, adj.delta, id, adj.reason, "adjust:" + id, actor.id, now);
  balanceAdd(db, adj.user_id, adj.delta, now);
  const entry = db.prepare("SELECT * FROM points_ledger WHERE id = ?").get(ledgerId) as any;
  auditOk(db, actor, "adjustment.approve", "adjustment", id, null, { status: "PENDING", delta: adj.delta }, { status: "APPROVED", entryId: ledgerId }, requestId);
  return { data: { adjustment: mapAdjustment(db.prepare("SELECT * FROM point_adjustments WHERE id = ?").get(id)), entry: mapLedger(entry), balance: balanceOf(db, adj.user_id) } };
}

export function getRules(db: any, actor: any) {
  return { rule: activeRule(db) };
}

export function createRule(db: any, actor: any, body: any, requestId?: string) {
  requireRole(actor, ["supervisor"]);
  const before = activeRule(db);
  let next: any;
  try { next = validateRulePatch(body || {}, before); } catch (e: any) { denied(422, "RULE_INVALID", e.message || "规则非法"); }
  const count = Number((db.prepare("SELECT COUNT(*) AS n FROM point_rules").get() as any).n);
  const version = "v" + (count + 1);
  const now = nowIso();
  db.prepare("UPDATE point_rules SET active = 0 WHERE active = 1").run();
  db.prepare("INSERT INTO point_rules (version, body_json, created_by, created_at, active) VALUES (?,?,?,?,1)").run(version, JSON.stringify(next), actor.id, now);
  auditOk(db, actor, "rules.update", "rule", version, null, before, Object.assign({ version }, next), requestId);
  return { status: 201, data: { rule: activeRule(db) } };
}
