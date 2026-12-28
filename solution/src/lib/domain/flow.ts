import { ApiError, newId, nowIso } from "../http";
import { auditOk, denied, loadItem, loadSnapshot, requireRole, requireSite } from "./common";
import { balanceAdd, balanceOf } from "./points";
import { mapAssignment, mapItem, mapLedger, mapOffer, mapUser } from "../views";
import { activeRule, calcPoints } from "../rules";
import { offerView } from "./items";

export function matchItem(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["registrar", "dispatcher", "supervisor"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  if (item.intent !== "DONATE") denied(409, "NOT_DONATE_ITEM", "置换意向的物品不能匹配接收方");
  if (item.status !== "PENDING_MATCH") denied(409, "ITEM_NOT_MATCHABLE", "只有待匹配的物品可以匹配接收方");
  const receiverId = String(body && body.receiverId || "");
  const rec = db.prepare("SELECT * FROM receivers WHERE id = ?").get(receiverId) as any;
  if (!rec || !rec.active) denied(422, "RECEIVER_INVALID", "接收方不存在或已停用");
  let cats: string[] = [];
  try { cats = JSON.parse(rec.categories_json); } catch (e) {}
  if (!cats.includes(item.category_id)) denied(409, "RECEIVER_CATEGORY", "接收方不收该类物品");
  const used = Number((db.prepare("SELECT COUNT(*) AS n FROM receiver_assignments ra JOIN items i ON i.id = ra.item_id WHERE ra.receiver_id = ? AND i.status IN ('MATCHED','IN_TRANSIT','RECEIVED','DISPUTED')").get(receiverId) as any).n);
  if (used >= Number(rec.quota)) denied(409, "RECEIVER_QUOTA_FULL", "接收方余量不足");
  const now = nowIso();
  const res = db.prepare("UPDATE items SET status = 'MATCHED', updated_at = ? WHERE id = ? AND status = 'PENDING_MATCH'").run(now, id);
  if (Number(res.changes) !== 1) denied(409, "ITEM_NOT_MATCHABLE", "物品状态已变化");
  db.prepare("INSERT INTO receiver_assignments (item_id, receiver_id, matched_by, matched_at) VALUES (?,?,?,?)").run(id, receiverId, actor.id, now);
  auditOk(db, actor, "item.match", "item", id, id, { status: "PENDING_MATCH" }, { status: "MATCHED", receiverId }, requestId);
  return { data: { item: mapItem(loadItem(db, id)), assignment: mapAssignment(db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(id)) } };
}

export function transitItem(db: any, actor: any, id: string, requestId?: string) {
  requireRole(actor, ["registrar", "dispatcher", "supervisor"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  if (item.status !== "MATCHED") denied(409, "ITEM_STATE", "只有已匹配的物品可以交运");
  const now = nowIso();
  const res = db.prepare("UPDATE items SET status = 'IN_TRANSIT', updated_at = ? WHERE id = ? AND status = 'MATCHED'").run(now, id);
  if (Number(res.changes) !== 1) denied(409, "ITEM_STATE", "物品状态已变化");
  db.prepare("UPDATE receiver_assignments SET transit_at = ? WHERE item_id = ?").run(now, id);
  auditOk(db, actor, "item.transit", "item", id, id, { status: "MATCHED" }, { status: "IN_TRANSIT" }, requestId);
  return { data: { item: mapItem(loadItem(db, id)), assignment: mapAssignment(db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(id)) } };
}

export function receiveItem(db: any, actor: any, id: string, requestId?: string) {
  requireRole(actor, ["receiver"]);
  const item = loadItem(db, id);
  const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(id) as any;
  if (!ra || ra.receiver_id !== actor.receiver_id) denied(403, "FORBIDDEN", "只能确认本接收方的单据");
  if (item.status !== "IN_TRANSIT") denied(409, "ITEM_STATE", "只有运送中的物品可以确认签收");
  const now = nowIso();
  const res = db.prepare("UPDATE items SET status = 'RECEIVED', updated_at = ? WHERE id = ? AND status = 'IN_TRANSIT'").run(now, id);
  if (Number(res.changes) !== 1) denied(409, "ITEM_STATE", "物品状态已变化");
  db.prepare("UPDATE receiver_assignments SET received_at = ? WHERE item_id = ?").run(now, id);
  auditOk(db, actor, "item.receive", "item", id, id, { status: "IN_TRANSIT" }, { status: "RECEIVED" }, requestId);
  return { data: { item: mapItem(loadItem(db, id)), assignment: mapAssignment(db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(id)) } };
}

export function awardItem(db: any, actor: any, id: string, requestId?: string) {
  requireRole(actor, ["registrar"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  const openDispute = db.prepare("SELECT id FROM disputes WHERE item_id = ? AND status = 'OPEN'").get(id) as any;
  if (item.status === "DISPUTED" || openDispute) denied(409, "DISPUTE_PENDING", "争议未决期间暂停积分入账");
  if (item.status !== "RECEIVED") denied(409, "ITEM_NOT_RECEIVED", "只有已签收入库的物品可以验收发分");
  const existing = db.prepare("SELECT id FROM points_ledger WHERE ref_type = 'item' AND ref_id = ? AND kind = 'EARN'").get(id) as any;
  if (existing) denied(409, "ALREADY_AWARDED", "该物品已入账，不可重复发分");
  const rule = activeRule(db);
  if (!rule) denied(500, "NO_ACTIVE_RULE", "缺少生效的积分规则");
  const snap = loadSnapshot(db, id);
  const src = snap || { categoryId: item.category_id, condition: item.condition, qty: item.qty };
  const delta = calcPoints(rule, src.categoryId, src.condition, src.qty);
  const now = nowIso(); const entryId = newId("PL");
  db.prepare("INSERT INTO points_ledger (id, user_id, delta, kind, ref_type, ref_id, reason, rule_version, request_key, actor_id, created_at) VALUES (?,?,?, 'EARN', 'item', ?, ?, ?, ?, ?, ?)").run(entryId, item.resident_id, delta, id, "验收发分", rule.version, "award:item:" + id, actor.id, now);
  balanceAdd(db, item.resident_id, delta, now);
  const entry = db.prepare("SELECT * FROM points_ledger WHERE id = ?").get(entryId) as any;
  auditOk(db, actor, "points.award", "item", id, id, null, { entryId, delta, userId: item.resident_id, ruleVersion: rule.version }, requestId);
  return { status: 201, data: { entry: mapLedger(entry), balance: balanceOf(db, item.resident_id), ruleVersion: rule.version } };
}

export function createExchange(db: any, actor: any, body: any, requestId?: string) {
  requireRole(actor, ["resident"]);
  const itemA = String(body && body.itemId || ""), itemB = String(body && body.targetItemId || "");
  if (!itemA || !itemB || itemA === itemB) denied(422, "VALIDATION", "请选择两件不同的置换物品");
  const a = loadItem(db, itemA), b = loadItem(db, itemB);
  if (a.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能拿本人的物品发起置换");
  if (b.resident_id === actor.id) denied(422, "VALIDATION", "置换双方须为不同居民");
  for (const it of [a, b]) {
    if (it.intent !== "EXCHANGE") denied(409, "NOT_EXCHANGE_ITEM", "只有置换意向的物品可以发起置换");
    if (it.status !== "PENDING_MATCH") denied(409, "ITEM_NOT_LOCKABLE", "只有待匹配状态的置换物品可以发起置换");
  }
  const now = nowIso(); const id = newId("EXO");
  db.prepare("INSERT INTO exchange_offers (id, item_a, item_b, proposer_id, partner_id, status, created_at) VALUES (?,?,?,?,?, 'PENDING', ?)").run(id, itemA, itemB, actor.id, b.resident_id, now);
  const offer = db.prepare("SELECT * FROM exchange_offers WHERE id = ?").get(id) as any;
  auditOk(db, actor, "exchange.propose", "exchange", id, itemA, null, { status: "PENDING", itemA, itemB, partnerId: b.resident_id }, requestId);
  return { status: 201, data: { offer: offerView(db, offer) } };
}

function dealView(db: any, deal: any) {
  const items = db.prepare("SELECT * FROM exchange_deal_items WHERE deal_id = ? ORDER BY side ASC").all(deal.id) as any[];
  return { id: deal.id, offerId: deal.offer_id, createdAt: deal.created_at, items: items.map((x: any) => ({ itemId: x.item_id, side: x.side })) };
}

export function confirmExchange(db: any, actor: any, id: string, requestId?: string) {
  const offer = db.prepare("SELECT * FROM exchange_offers WHERE id = ?").get(id) as any;
  if (!offer) denied(404, "EXCHANGE_NOT_FOUND", "置换邀约不存在");
  if (actor.role !== "resident" || actor.id !== offer.partner_id) denied(403, "NOT_PARTNER", "只有被邀约的居民可以确认成交");
  if (offer.status === "DEAL") {
    const deal = db.prepare("SELECT * FROM exchange_deals WHERE id = ?").get(offer.deal_id) as any;
    const entries = db.prepare("SELECT * FROM points_ledger WHERE ref_type = 'item' AND ref_id IN (?, ?) AND kind = 'EARN'").all(offer.item_a, offer.item_b) as any[];
    return { data: { offer: offerView(db, offer), deal: dealView(db, deal), entries: entries.map(mapLedger), repeated: true } };
  }
  if (offer.status !== "PENDING") denied(409, "EXCHANGE_CLOSED", "该置换邀约已结束");
  const a = loadItem(db, offer.item_a), b = loadItem(db, offer.item_b);
  for (const it of [a, b]) {
    if (it.intent !== "EXCHANGE") denied(409, "NOT_EXCHANGE_ITEM", "只有置换意向的物品可以成交");
    if (it.status !== "PENDING_MATCH") denied(409, "ITEM_NOT_LOCKABLE", "物品已被匹配或锁定，不能置换");
  }
  const rule = activeRule(db);
  if (!rule) denied(500, "NO_ACTIVE_RULE", "缺少生效的积分规则");
  const now = nowIso(); const dealId = newId("EXD");
  const res = db.prepare("UPDATE exchange_offers SET status = 'DEAL', closed_at = ?, deal_id = ? WHERE id = ? AND status = 'PENDING'").run(now, dealId, id);
  if (Number(res.changes) !== 1) denied(409, "EXCHANGE_CLOSED", "该置换邀约已结束");
  db.prepare("INSERT INTO exchange_deals (id, offer_id, created_at) VALUES (?,?,?)").run(dealId, id, now);
  for (const [it, side] of [[a, "A"], [b, "B"]] as any[]) {
    try {
      db.prepare("INSERT INTO exchange_deal_items (item_id, deal_id, side) VALUES (?,?,?)").run(it.id, dealId, side);
    } catch (e) {
      denied(409, "ITEM_NOT_LOCKABLE", "物品已被其他置换成交锁定");
    }
  }
  for (const it of [a, b]) {
    const upd = db.prepare("UPDATE items SET status = 'EXCHANGED', updated_at = ? WHERE id = ? AND status = 'PENDING_MATCH'").run(now, it.id);
    if (Number(upd.changes) !== 1) denied(409, "ITEM_NOT_LOCKABLE", "物品已被匹配或锁定，不能置换");
  }
  const entries: any[] = [];
  for (const it of [a, b]) {
    const snap = loadSnapshot(db, it.id);
    const src = snap || { categoryId: it.category_id, condition: it.condition, qty: it.qty };
    const delta = calcPoints(rule, src.categoryId, src.condition, src.qty);
    const entryId = newId("PL");
    db.prepare("INSERT INTO points_ledger (id, user_id, delta, kind, ref_type, ref_id, reason, rule_version, request_key, actor_id, created_at) VALUES (?,?,?, 'EARN', 'item', ?, ?, ?, ?, ?, ?)").run(entryId, it.resident_id, delta, it.id, "置换成交发分", rule.version, "exchange:" + dealId + ":" + it.id, actor.id, now);
    balanceAdd(db, it.resident_id, delta, now);
    entries.push(db.prepare("SELECT * FROM points_ledger WHERE id = ?").get(entryId));
  }
  const deal = db.prepare("SELECT * FROM exchange_deals WHERE id = ?").get(dealId) as any;
  auditOk(db, actor, "exchange.deal", "exchange", id, a.id, { offer: "PENDING", itemA: a.status, itemB: b.status }, { dealId, itemA: "EXCHANGED", itemB: "EXCHANGED", entries: entries.map((e: any) => ({ id: e.id, userId: e.user_id, delta: e.delta })) }, requestId);
  auditOk(db, actor, "exchange.deal", "exchange", id, b.id, { offer: "PENDING" }, { dealId, itemB: "EXCHANGED" }, requestId);
  const updated = db.prepare("SELECT * FROM exchange_offers WHERE id = ?").get(id) as any;
  return { status: 201, data: { offer: offerView(db, updated), deal: dealView(db, deal), entries: entries.map(mapLedger) } };
}

export function listExchangeCandidates(db: any, actor: any) {
  requireRole(actor, ["resident", "supervisor"]);
  const rows = db.prepare("SELECT i.id, i.title, i.resident_id, i.category_id, i.condition, i.qty, u.name AS owner_name FROM items i JOIN users u ON u.id = i.resident_id WHERE i.intent = 'EXCHANGE' AND i.status = 'PENDING_MATCH' ORDER BY i.created_at DESC").all() as any[];
  return { candidates: rows.filter((r: any) => r.resident_id !== actor.id).map((r: any) => ({ id: r.id, title: r.title, ownerId: r.resident_id, ownerName: r.owner_name, categoryId: r.category_id, condition: r.condition, qty: r.qty })), mine: rows.filter((r: any) => r.resident_id === actor.id).map((r: any) => ({ id: r.id, title: r.title, categoryId: r.category_id, condition: r.condition, qty: r.qty })) };
}

export function listExchanges(db: any, actor: any) {
  let rows: any[] = [];
  if (actor.role === "resident") rows = db.prepare("SELECT * FROM exchange_offers WHERE proposer_id = ? OR partner_id = ? ORDER BY created_at DESC").all(actor.id, actor.id);
  else if (actor.role === "supervisor") rows = db.prepare("SELECT * FROM exchange_offers ORDER BY created_at DESC").all();
  else denied(403, "FORBIDDEN", "当前角色不能查看置换");
  return { offers: rows.map((o: any) => offerView(db, o)) };
}