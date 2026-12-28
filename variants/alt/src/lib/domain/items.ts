import { ApiError, newId, nowIso } from "../http";
import { auditOk, denied, loadItem, requireRole, requireSite, snapshotRow } from "./common";
import { mapAmendment, mapAppointment, mapAssignment, mapDispute, mapItem, mapLedger, mapOffer, mapPhoto, mapTask, mapUserRow } from "../views";
import { preparePhoto, storePhoto, MAX_PHOTOS_PER_OWNER } from "../photos";

export const FORBIDDEN_TERMS = ["食品", "药品", "处方", "打火机", "酒精", "危险品", "身份证", "银行卡", "手机号", "护照", "开封"];
export const CONDITIONS = ["NEW", "GOOD", "FAIR"];
export const INTENTS = ["DONATE", "EXCHANGE"];

export function screenForbidden(text: string): string | null {
  for (const term of FORBIDDEN_TERMS) if (text.includes(term)) return term;
  return null;
}

function validateItemFields(db: any, fields: any) {
  const title = typeof fields.title === "string" ? fields.title.trim() : "";
  const description = typeof fields.description === "string" ? fields.description.trim() : "";
  const qty = Number(fields.qty);
  const condition = String(fields.condition || "");
  const intent = String(fields.intent || "");
  const categoryId = String(fields.categoryId || "");
  if (title.length < 2 || title.length > 60) denied(422, "VALIDATION", "名称须为 2-60 个字");
  if (description.length > 500) denied(422, "VALIDATION", "说明不得超过 500 字");
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) denied(422, "VALIDATION", "数量须为 1-20 的整数");
  if (!CONDITIONS.includes(condition)) denied(422, "VALIDATION", "成色非法");
  if (!INTENTS.includes(intent)) denied(422, "VALIDATION", "意向非法");
  const cat = db.prepare("SELECT * FROM categories WHERE id = ? AND allowed = 1").get(categoryId);
  if (!cat) denied(422, "CATEGORY_NOT_ALLOWED", "只收目录内的旧物类别");
  const bad = screenForbidden(title + " " + description);
  if (bad) denied(422, "ITEM_FORBIDDEN", "目录不收含「" + bad + "」的物品");
  return { title, description, qty, condition, intent, categoryId };
}

export function createItem(db: any, actor: any, body: any, requestId?: string) {
  requireRole(actor, ["resident"]);
  const f = validateItemFields(db, body || {});
  const now = nowIso();
  const id = newId("IT");
  db.prepare("INSERT INTO items (id, resident_id, site_id, category_id, title, qty, condition, intent, description, status, reject_reason, return_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'SUBMITTED', NULL, 0, ?, ?)").run(id, actor.id, actor.site_id, f.categoryId, f.title, f.qty, f.condition, f.intent, f.description, now, now);
  const item = loadItem(db, id);
  auditOk(db, actor, "item.create", "item", id, id, null, { status: "SUBMITTED", title: f.title, categoryId: f.categoryId, qty: f.qty, condition: f.condition, intent: f.intent }, requestId);
  return { status: 201, data: { item: mapItem(item) } };
}

export function listItems(db: any, actor: any, query: any) {
  let rows: any[] = [];
  const category = query.category ? String(query.category) : "";
  const status = query.status ? String(query.status) : "";
  const where: string[] = [];
  const args: any[] = [];
  if (actor.role === "resident") { where.push("i.resident_id = ?"); args.push(actor.id); }
  else if (actor.role === "registrar" || actor.role === "dispatcher") { where.push("i.site_id = ?"); args.push(actor.site_id); }
  else if (actor.role === "supervisor") { /* 全部站点 */ }
  else if (actor.role === "receiver") { where.push("ra.receiver_id = ?"); args.push(actor.receiver_id); }
  else denied(403, "FORBIDDEN", "当前角色不能浏览物品列表");
  if (category) { where.push("i.category_id = ?"); args.push(category); }
  if (status) { where.push("i.status = ?"); args.push(status); }
  const sql = "SELECT i.* FROM items i LEFT JOIN receiver_assignments ra ON ra.item_id = i.id" + (where.length ? " WHERE " + where.join(" AND ") : "") + " ORDER BY i.created_at DESC, i.id DESC";
  rows = db.prepare(sql).all(...args);
  const categories = db.prepare("SELECT * FROM categories").all();
  const catMap: Record<string, any> = {};
  for (const c of categories as any[]) catMap[c.id] = c;
  const items = rows.map((r: any) => Object.assign(mapItem(r), { categoryName: catMap[r.category_id]?.name || r.category_id }));
  return { items };
}

function canViewItem(db: any, actor: any, item: any, task?: any): boolean {
  if (actor.role === "supervisor") return true;
  if (actor.role === "resident") return item.resident_id === actor.id;
  if (actor.role === "registrar" || actor.role === "dispatcher") return actor.site_id === item.site_id;
  if (actor.role === "receiver") {
    const ra = db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(item.id) as any;
    return !!ra && ra.receiver_id === actor.receiver_id;
  }
  if (actor.role === "picker") {
    const t = task || db.prepare("SELECT * FROM tasks WHERE item_id = ? AND picker_id = ? ORDER BY assigned_at DESC LIMIT 1").get(item.id, actor.id);
    return !!t;
  }
  return false;
}

export function itemDetail(db: any, actor: any, id: string) {
  const item = loadItem(db, id);
  if (!canViewItem(db, actor, item)) denied(403, "FORBIDDEN", "无权查看该物品");
  const snapRow = snapshotRow(db, id);
  const amendments = (db.prepare("SELECT * FROM amendments WHERE item_id = ? ORDER BY created_at ASC, id ASC").all(id) as any[]).map((a: any) => mapAmendment(a));
  const photos = (db.prepare("SELECT * FROM photos WHERE owner_type = 'item' AND owner_id = ? ORDER BY created_at ASC, id ASC").all(id) as any[]).map(mapPhoto);
  const apptRow = db.prepare("SELECT * FROM appointments WHERE item_id = ? ORDER BY created_at DESC, id DESC LIMIT 1").get(id) as any;
  const appointment = apptRow ? mapAppointment(apptRow, apptExtra(db, apptRow)) : null;
  const taskRow = apptRow ? (db.prepare("SELECT * FROM tasks WHERE appointment_id = ?").get(apptRow.id) as any) : null;
  const task = taskRow ? mapTask(taskRow, { itemTitle: item.title }) : null;
  const assignment = mapAssignment(db.prepare("SELECT * FROM receiver_assignments WHERE item_id = ?").get(id));
  const disputeRow = db.prepare("SELECT * FROM disputes WHERE item_id = ?").get(id) as any;
  let dispute: any = null;
  if (disputeRow) {
    const dphotos = db.prepare("SELECT p.* FROM dispute_photos dp JOIN photos p ON p.id = dp.photo_id WHERE dp.dispute_id = ? ORDER BY p.created_at ASC").all(disputeRow.id) as any[];
    dispute = mapDispute(disputeRow, dphotos.map(mapPhoto));
  }
  const offers = item.intent === "EXCHANGE" ? (db.prepare("SELECT * FROM exchange_offers WHERE item_a = ? OR item_b = ? ORDER BY created_at DESC").all(id, id) as any[]).map((o: any) => offerView(db, o)) : [];
  const entries = canSeeItemPoints(actor, item) ? (db.prepare("SELECT * FROM points_ledger WHERE ref_type = 'item' AND ref_id = ? ORDER BY created_at ASC").all(id) as any[]).map(mapLedger) : [];
  const cat = db.prepare("SELECT * FROM categories WHERE id = ?").get(item.category_id) as any;
  const resident = mapUserRow(db, item.resident_id);
  const rh = db.prepare("SELECT * FROM reverse_handovers WHERE item_id = ?").get(id) as any;
  const reverseHandover = rh ? { itemId: rh.item_id, disputeId: rh.dispute_id, receiverId: rh.receiver_id, residentId: rh.resident_id, createdBy: rh.created_by, createdAt: rh.created_at, note: rh.note } : null;
  return { item: Object.assign(mapItem(item), { categoryName: cat ? cat.name : item.category_id }), resident, snapshotRow: snapRow, amendments, photos, appointment, task, assignment, dispute, exchanges: offers, points: entries, reverseHandover };
}

function canSeeItemPoints(actor: any, item: any): boolean {
  if (actor.role === "supervisor") return true;
  if (actor.role === "resident") return actor.id === item.resident_id;
  return false;
}

export function apptExtra(db: any, appt: any) {
  const item = db.prepare("SELECT title, resident_id FROM items WHERE id = ?").get(appt.item_id) as any;
  const resident = db.prepare("SELECT name FROM users WHERE id = ?").get(appt.resident_id) as any;
  const picker = appt.picker_id ? db.prepare("SELECT name FROM users WHERE id = ?").get(appt.picker_id) as any : null;
  const building = db.prepare("SELECT label FROM buildings WHERE id = ?").get(appt.building_id) as any;
  const task = db.prepare("SELECT status FROM tasks WHERE appointment_id = ?").get(appt.id) as any;
  return { itemTitle: item ? item.title : null, residentName: resident ? resident.name : null, pickerName: picker ? picker.name : null, buildingLabel: building ? building.label : appt.building_id, taskStatus: task ? task.status : null };
}

export function offerView(db: any, o: any) {
  const a = db.prepare("SELECT title, resident_id FROM items WHERE id = ?").get(o.item_a) as any;
  const b = db.prepare("SELECT title, resident_id FROM items WHERE id = ?").get(o.item_b) as any;
  return mapOffer(o, { itemATitle: a ? a.title : null, itemBTitle: b ? b.title : null });
}

export function updateItem(db: any, actor: any, id: string, body: any, requestId?: string) {
  const item = loadItem(db, id);
  if (actor.role !== "resident" || item.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能修改本人的登记");
  if (item.status !== "SUBMITTED") denied(409, "ITEM_LOCKED", "已受理的登记不可修改，只能由登记员追加修订单");
  const merged = { title: body.title !== undefined ? body.title : item.title, description: body.description !== undefined ? body.description : item.description, qty: body.qty !== undefined ? body.qty : item.qty, condition: body.condition !== undefined ? body.condition : item.condition, intent: body.intent !== undefined ? body.intent : item.intent, categoryId: body.categoryId !== undefined ? body.categoryId : item.category_id };
  const f = validateItemFields(db, merged);
  db.prepare("UPDATE items SET category_id = ?, title = ?, qty = ?, condition = ?, intent = ?, description = ?, updated_at = ? WHERE id = ? AND status = 'SUBMITTED'").run(f.categoryId, f.title, f.qty, f.condition, f.intent, f.description, nowIso(), id);
  const before = { title: item.title, qty: item.qty, condition: item.condition, intent: item.intent, categoryId: item.category_id, description: item.description };
  auditOk(db, actor, "item.update", "item", id, id, before, f, requestId);
  return { data: { item: mapItem(loadItem(db, id)) } };
}

export function acceptItem(db: any, actor: any, id: string, requestId?: string) {
  requireRole(actor, ["registrar"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  if (item.status !== "SUBMITTED") denied(409, "ITEM_NOT_SUBMITTED", "只有待受理的登记可以受理");
  const now = nowIso();
  const photos = db.prepare("SELECT id FROM photos WHERE owner_type = 'item' AND owner_id = ? ORDER BY created_at ASC").all(id) as any[];
  const snapshot = { itemId: id, residentId: item.resident_id, siteId: item.site_id, categoryId: item.category_id, title: item.title, qty: item.qty, condition: item.condition, intent: item.intent, description: item.description, photos: photos.map((p: any) => p.id), acceptedBy: actor.id, acceptedAt: now };
  db.prepare("INSERT INTO item_snapshots (item_id, snapshot_json, accepted_by, accepted_at, request_id) VALUES (?,?,?,?,?)").run(id, JSON.stringify(snapshot), actor.id, now, requestId || null);
  const res = db.prepare("UPDATE items SET status = 'ACCEPTED', updated_at = ? WHERE id = ? AND status = 'SUBMITTED'").run(now, id);
  if (Number(res.changes) !== 1) denied(409, "ITEM_NOT_SUBMITTED", "只有待受理的登记可以受理");
  auditOk(db, actor, "item.accept", "item", id, id, { status: "SUBMITTED" }, { status: "ACCEPTED", snapshot }, requestId);
  return { data: { item: mapItem(loadItem(db, id)), snapshot: snapshotRow(db, id) } };
}

export function rejectItem(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["registrar"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  if (item.status !== "SUBMITTED") denied(409, "ITEM_NOT_SUBMITTED", "只有待受理的登记可以拒收");
  const reason = String(body && body.reason || "").trim();
  if (reason.length < 2 || reason.length > 300) denied(422, "VALIDATION", "拒收原因须为 2-300 个字");
  db.prepare("UPDATE items SET status = 'REJECTED', reject_reason = ?, updated_at = ? WHERE id = ? AND status = 'SUBMITTED'").run(reason, nowIso(), id);
  auditOk(db, actor, "item.reject", "item", id, id, { status: "SUBMITTED" }, { status: "REJECTED", reason }, requestId);
  return { data: { item: mapItem(loadItem(db, id)) } };
}

export function amendItem(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["registrar"]);
  const item = loadItem(db, id);
  requireSite(actor, item.site_id);
  const snap = db.prepare("SELECT * FROM item_snapshots WHERE item_id = ?").get(id) as any;
  if (!snap) denied(409, "AMENDMENT_NOT_ALLOWED", "只有已受理的登记可以追加修订单");
  const note = String(body && body.note || "").trim();
  if (note.length < 2 || note.length > 200) denied(422, "VALIDATION", "修订单说明须为 2-200 个字");
  const patchIn = (body && body.patch) || {};
  const patch: any = {};
  if (patchIn.qty !== undefined) { const q = Number(patchIn.qty); if (!Number.isInteger(q) || q < 1 || q > 20) denied(422, "VALIDATION", "数量须为 1-20 的整数"); patch.qty = q; }
  if (patchIn.condition !== undefined) { if (!CONDITIONS.includes(String(patchIn.condition))) denied(422, "VALIDATION", "成色非法"); patch.condition = String(patchIn.condition); }
  if (patchIn.description !== undefined) { const d = String(patchIn.description).trim(); if (d.length > 500) denied(422, "VALIDATION", "说明不得超过 500 字"); patch.description = d; }
  for (const key of Object.keys(patchIn)) { if (!["qty", "condition", "description"].includes(key)) denied(422, "VALIDATION", "修订单只能修改数量、成色或说明"); }
  if (!Object.keys(patch).length) denied(422, "VALIDATION", "修订单至少包含一个有效字段");
  const now = nowIso(); const amendId = newId("AM");
  db.prepare("INSERT INTO amendments (id, item_id, actor_id, note, patch_json, created_at, request_id) VALUES (?,?,?,?,?,?,?)").run(amendId, id, actor.id, note, JSON.stringify(patch), now, requestId || null);
  auditOk(db, actor, "item.amend", "item", id, id, JSON.parse(snap.snapshot_json), { amendmentId: amendId, note, patch }, requestId);
  const amendments = (db.prepare("SELECT * FROM amendments WHERE item_id = ? ORDER BY created_at ASC, id ASC").all(id) as any[]).map(mapAmendment);
  return { status: 201, data: { amendment: mapAmendment(db.prepare("SELECT * FROM amendments WHERE id = ?").get(amendId)), amendments, snapshot: snapshotRow(db, id) } };
}

export async function prepareUploads(files: any[]): Promise<any[]> {
  const prepared: any[] = [];
  for (const f of files) prepared.push(await preparePhoto(f));
  return prepared;
}

export function addPhotosPrepared(db: any, actor: any, id: string, prepared: any[], requestId?: string) {
  const item = loadItem(db, id);
  if (actor.role !== "resident" || item.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能为本人登记上传照片");
  if (item.status !== "SUBMITTED") denied(409, "ITEM_LOCKED", "受理后不能再修改照片");
  if (!prepared || !prepared.length) denied(422, "PHOTO_TYPE", "请选择至少一张照片");
  const count = Number((db.prepare("SELECT COUNT(*) AS n FROM photos WHERE owner_type = 'item' AND owner_id = ?").get(id) as any).n);
  if (count + prepared.length > MAX_PHOTOS_PER_OWNER) denied(422, "PHOTO_LIMIT", "每件登记最多 3 张照片");
  for (const p of prepared) storePhoto(db, p, "item", id);
  const photos = (db.prepare("SELECT * FROM photos WHERE owner_type = 'item' AND owner_id = ? ORDER BY created_at ASC, id ASC").all(id) as any[]).map(mapPhoto);
  auditOk(db, actor, "item.photo.add", "item", id, id, { photoCount: count }, { photoCount: photos.length }, requestId);
  return { status: 201, data: { photos } };
}
