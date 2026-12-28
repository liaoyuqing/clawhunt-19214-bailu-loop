import { newId, nowIso } from "../http";
import { auditOk, denied, loadItem, requireRole, requireSite, snapshotRow } from "./common";
import { balanceAdd } from "./points";
import { mapDispute, mapItem, mapLedger, mapPhoto } from "../views";
import { storePhoto, MAX_PHOTOS_PER_OWNER } from "../photos";

const OPEN_WINDOW_MS = 72 * 3600 * 1000;
const HANDLER_ACTIONS = [
  "item.accept", "item.reject", "item.amend", "item.match", "item.transit", "item.receive",
  "points.award", "appointment.book", "appointment.confirm", "appointment.reschedule", "appointment.cancel",
  "appointment.dispatch", "task.depart", "task.check", "task.handover", "task.return",
  "exchange.propose", "exchange.deal", "dispute.open",
];

function disputePhotos(db: any, disputeId: string) {
  const rows = db.prepare("SELECT p.* FROM dispute_photos dp JOIN photos p ON p.id = dp.photo_id WHERE dp.dispute_id = ? ORDER BY p.created_at ASC, p.id ASC").all(disputeId) as any[];
  return rows.map(mapPhoto);
}

function disputeItem(db: any, disputeId: string) {
  const d = db.prepare("SELECT * FROM disputes WHERE id = ?").get(disputeId) as any;
  const item = loadItem(db, d.item_id);
  return item;
}

function canViewDispute(db: any, actor: any, d: any): boolean {
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(d.item_id) as any;
  if (!item) return false;
  if (actor.role === "supervisor") return true;
  if (actor.role === "resident") return item.resident_id === actor.id;
  if (actor.role === "registrar" || actor.role === "dispatcher") return actor.site_id === item.site_id;
  if (actor.role === "receiver") {
    const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(item.id) as any;
    return !!ra && ra.receiver_id === actor.receiver_id;
  }
  return false;
}

export function listDisputes(db: any, actor: any) {
  if (actor.role === "picker") denied(403, "FORBIDDEN", "当前角色不能查看争议");
  const rows = db.prepare("SELECT * FROM disputes ORDER BY created_at DESC, id DESC").all() as any[];
  const visible = rows.filter((d: any) => canViewDispute(db, actor, d));
  const out = visible.map((d: any) => {
    const item = db.prepare("SELECT title, resident_id, status FROM items WHERE id = ?").get(d.item_id) as any;
    return Object.assign(mapDispute(d, disputePhotos(db, d.id)), { itemTitle: item ? item.title : null, itemStatus: item ? item.status : null });
  });
  return { disputes: out };
}

export function getDispute(db: any, actor: any, id: string) {
  const d = db.prepare("SELECT * FROM disputes WHERE id = ?").get(id) as any;
  if (!d) denied(404, "DISPUTE_NOT_FOUND", "争议不存在");
  if (!canViewDispute(db, actor, d)) denied(403, "FORBIDDEN", "无权查看该争议");
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(d.item_id) as any;
  return { dispute: mapDispute(d, disputePhotos(db, d.id)), item: mapItem(item), snapshot: snapshotRow(db, d.item_id) };
}

export function openDisputePrepared(db: any, actor: any, itemId: string, reasonRaw: any, prepared: any[], requestId?: string) {
  const item = loadItem(db, itemId);
  let allowed = false;
  if (actor.role === "resident" && item.resident_id === actor.id) allowed = true;
  if (actor.role === "receiver") {
    const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(itemId) as any;
    if (ra && ra.receiver_id === actor.receiver_id) allowed = true;
  }
  if (!allowed) denied(403, "FORBIDDEN", "只有登记居民或该件接收方可以发起争议");
  if (item.status === "DISPUTED") denied(409, "ALREADY_DISPUTED", "该物品已有争议");
  if (item.status !== "RECEIVED") denied(409, "DISPUTE_NOT_AVAILABLE", "只有已签收的物品可以发起争议");
  const existing = db.prepare("SELECT id, status FROM disputes WHERE item_id = ?").get(itemId) as any;
  if (existing) denied(409, "ALREADY_DISPUTED", "每件物品只能发起一次争议");
  const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(itemId) as any;
  if (!ra || !ra.received_at) denied(409, "DISPUTE_NOT_AVAILABLE", "缺少签收时间，无法发起争议");
  const receivedMs = Date.parse(ra.received_at);
  if (Date.now() - receivedMs > OPEN_WINDOW_MS) denied(409, "DISPUTE_WINDOW_EXPIRED", "已超过签收后 72 小时的争议时限");
  const reason = String(reasonRaw || "").trim();
  if (reason.length < 4 || reason.length > 500) denied(422, "EVIDENCE_REQUIRED", "发起争议须填写不少于 4 个字的原因说明");
  if ((prepared || []).length > MAX_PHOTOS_PER_OWNER) denied(422, "PHOTO_LIMIT", "争议补充照片最多 3 张");
  const now = nowIso(); const id = newId("DSP");
  db.prepare("INSERT INTO disputes (id, item_id, opened_by, opener_role, reason, status, created_at) VALUES (?,?,?,?,?, 'OPEN', ?)").run(id, itemId, actor.id, actor.role, reason, now);
  for (const p of prepared || []) {
    const photo = storePhoto(db, p, "dispute", id);
    db.prepare("INSERT INTO dispute_photos (dispute_id, photo_id) VALUES (?,?)").run(id, photo.id);
  }
  const upd = db.prepare("UPDATE items SET status = 'DISPUTED', updated_at = ? WHERE id = ? AND status = 'RECEIVED'").run(now, itemId);
  if (Number(upd.changes) !== 1) denied(409, "DISPUTE_NOT_AVAILABLE", "物品状态已变化，无法发起争议");
  auditOk(db, actor, "dispute.open", "dispute", id, itemId, { itemStatus: "RECEIVED" }, { itemStatus: "DISPUTED", disputeStatus: "OPEN", reason, photos: (prepared || []).length }, requestId);
  const d = db.prepare("SELECT * FROM disputes WHERE id = ?").get(id) as any;
  return { status: 201, data: { dispute: mapDispute(d, disputePhotos(db, id)), item: mapItem(loadItem(db, itemId)) } };
}

export function ruleDispute(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["supervisor"]);
  const d = db.prepare("SELECT * FROM disputes WHERE id = ?").get(id) as any;
  if (!d) denied(404, "DISPUTE_NOT_FOUND", "争议不存在");
  if (d.status !== "OPEN") denied(409, "DISPUTE_CLOSED", "该争议已裁定");
  const outcome = String(body && body.outcome || "");
  if (!["UPHOLD", "RETURN", "REVOKE"].includes(outcome)) denied(422, "VALIDATION", "裁定结果非法");
  const note = String(body && body.note || "").trim();
  if (note.length < 2 || note.length > 300) denied(422, "VALIDATION", "裁定说明须为 2-300 个字");
  const item = loadItem(db, d.item_id);
  const acted = Number((db.prepare("SELECT COUNT(*) AS n FROM audit WHERE item_id = ? AND actor_id = ? AND result = 'OK' AND action IN (" + HANDLER_ACTIONS.map(() => "?").join(",") + ")").get(d.item_id, actor.id, ...HANDLER_ACTIONS) as any).n);
  if (acted > 0) denied(403, "RECUSAL_REQUIRED", "原经手人须回避，不能裁定本人经办过的物品");
  const now = nowIso();
  const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(d.item_id) as any;
  const earn = db.prepare("SELECT * FROM points_ledger WHERE ref_type = 'item' AND ref_id = ? AND kind = 'EARN'").get(d.item_id) as any;
  const reversed = db.prepare("SELECT id FROM points_ledger WHERE ref_type = 'item' AND ref_id = ? AND kind = 'REVERSAL'").get(d.item_id) as any;
  let entry: any = null;
  const doReversal = (reasonText: string) => {
    if (!earn || reversed) return;
    const entryId = newId("PL");
    db.prepare("INSERT INTO points_ledger (id, user_id, delta, kind, ref_type, ref_id, reason, rule_version, request_key, actor_id, created_at) VALUES (?,?,?, 'REVERSAL', 'item', ?, ?, ?, ?, ?, ?)").run(entryId, earn.user_id, -Math.abs(Number(earn.delta)), d.item_id, reasonText, earn.rule_version || null, "reverse:item:" + d.item_id, actor.id, now);
    balanceAdd(db, earn.user_id, -Math.abs(Number(earn.delta)), now);
    entry = db.prepare("SELECT * FROM points_ledger WHERE id = ?").get(entryId) as any;
  };
  let newItemStatus = "RECEIVED";
  if (outcome === "UPHOLD") {
    newItemStatus = "RECEIVED";
    db.prepare("UPDATE items SET status = 'RECEIVED', updated_at = ? WHERE id = ? AND status = 'DISPUTED'").run(now, d.item_id);
  } else if (outcome === "RETURN") {
    if (!ra) denied(409, "DISPUTE_NOT_AVAILABLE", "缺少接收记录，无法退回");
    const handoverExists = db.prepare("SELECT item_id FROM reverse_handovers WHERE item_id = ?").get(d.item_id) as any;
    if (!handoverExists) {
      db.prepare("INSERT INTO reverse_handovers (item_id, dispute_id, receiver_id, resident_id, created_by, created_at, note) VALUES (?,?,?,?,?,?,?)").run(d.item_id, id, ra.receiver_id, item.resident_id, actor.id, now, note);
    }
    doReversal("退回冲正");
    newItemStatus = "AWAITING_REINSPECTION";
    db.prepare("UPDATE items SET status = 'AWAITING_REINSPECTION', return_count = return_count + 1, updated_at = ? WHERE id = ? AND status = 'DISPUTED'").run(now, d.item_id);
  } else {
    doReversal("撤回发放冲正");
    newItemStatus = "RECEIVED";
    db.prepare("UPDATE items SET status = 'RECEIVED', updated_at = ? WHERE id = ? AND status = 'DISPUTED'").run(now, d.item_id);
  }
  const closed = db.prepare("UPDATE disputes SET status = 'CLOSED', outcome = ?, ruled_by = ?, ruled_at = ?, rule_note = ? WHERE id = ? AND status = 'OPEN'").run(outcome, actor.id, now, note, id);
  if (Number(closed.changes) !== 1) denied(409, "DISPUTE_CLOSED", "该争议已裁定");
  auditOk(db, actor, "dispute.rule", "dispute", id, d.item_id, { dispute: "OPEN", item: "DISPUTED" }, { outcome, item: newItemStatus, reversal: entry ? { id: entry.id, delta: entry.delta } : null }, requestId);
  const updated = db.prepare("SELECT * FROM disputes WHERE id = ?").get(id) as any;
  return { data: { dispute: mapDispute(updated, disputePhotos(db, id)), item: mapItem(loadItem(db, d.item_id)), entry: entry ? mapLedger(entry) : null, outcome } };
}