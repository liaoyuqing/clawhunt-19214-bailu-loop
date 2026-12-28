import { ApiError, newId, nowIso } from "../http";
import { auditOk, denied, loadAppointment, loadItem, loadTask, loadUser, requireRole, requireSite, snapshotRow } from "./common";
import { apptExtra, CONDITIONS } from "./items";
import { mapAppointment, mapItem, mapTask } from "../views";
import { parseSlot, slotIso } from "../time";
import { calcPoints, activeRule } from "../rules";

const ACTIVE_APPT = ["PENDING_CONFIRM", "CONFIRMED", "ASSIGNED"];

function validateSlot(db: any, body: any, siteId: string) {
  const start = parseSlot(body && body.slotStart);
  const end = parseSlot(body && body.slotEnd);
  if (!start || !end) denied(422, "SLOT_INVALID", "时段格式须为带东八区偏移的 ISO 时间");
  if (start.dateStr !== end.dateStr) denied(422, "SLOT_INVALID", "时段须在同一天内");
  if (start.minutes % 30 !== 0 || end.minutes % 30 !== 0) denied(422, "SLOT_INVALID", "时段须按 30 分钟对齐");
  if (end.minutes - start.minutes !== 30) denied(422, "SLOT_INVALID", "每次预约时长固定为 30 分钟");
  if (start.minutes < 480 || end.minutes > 1200) denied(422, "SLOT_INVALID", "时段须在北京时间 08:00 至 20:00 之间");
  if (start.ms <= Date.now()) denied(422, "SLOT_INVALID", "只能预约尚未开始的时段");
  const buildingId = String(body.buildingId || "");
  const building = db.prepare("SELECT * FROM buildings WHERE id = ?").get(buildingId) as any;
  if (!building || building.site_id !== siteId) denied(422, "BUILDING_INVALID", "请选择本站点的合成楼牌");
  return { start, end, building };
}

function overlappingActiveAppointments(db: any, residentId: string, siteId: string, startMs: number, endMs: number, excludeId?: string) {
  const rows = db.prepare("SELECT * FROM appointments WHERE resident_id = ? AND site_id = ? AND status IN ('PENDING_CONFIRM','CONFIRMED','ASSIGNED')").all(residentId, siteId) as any[];
  return rows.filter((r: any) => r.id !== excludeId && Date.parse(r.slot_start) < endMs && Date.parse(r.slot_end) > startMs);
}

export function createAppointment(db: any, actor: any, itemId: string, body: any, requestId?: string) {
  const item = loadItem(db, itemId);
  if (actor.role !== "resident" || item.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能为本人登记预约取件");
  if (item.status !== "ACCEPTED") denied(409, "ITEM_NOT_ACCEPTED", "只有已受理待取件的物品可以预约");
  const v = validateSlot(db, body, item.site_id);
  const existingForItem = db.prepare("SELECT id FROM appointments WHERE item_id = ? AND status IN ('PENDING_CONFIRM','CONFIRMED','ASSIGNED')").get(itemId) as any;
  if (existingForItem) denied(409, "ITEM_ALREADY_BOOKED", "该物品已有生效中的取件预约");
  if (overlappingActiveAppointments(db, actor.id, item.site_id, v.start.ms, v.end.ms).length > 0) denied(409, "SLOT_CONFLICT", "同一时段已有预约，请换一个时段");
  const now = nowIso(); const id = newId("AP");
  db.prepare("INSERT INTO appointments (id, item_id, resident_id, site_id, slot_start, slot_end, building_id, route, status, picker_id, task_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?, 'PENDING_CONFIRM', NULL, NULL, ?, ?)").run(id, itemId, actor.id, item.site_id, slotIso(v.start.dateStr, v.start.minutes), slotIso(v.end.dateStr, v.end.minutes), v.building.id, v.building.route, now, now);
  auditOk(db, actor, "appointment.book", "appointment", id, itemId, null, { status: "PENDING_CONFIRM", slotStart: v.start.ms, slotEnd: v.end.ms, buildingId: v.building.id }, requestId);
  return { status: 201, data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))) } };
}

export function listAppointments(db: any, actor: any) {
  let rows: any[] = [];
  if (actor.role === "resident") rows = db.prepare("SELECT * FROM appointments WHERE resident_id = ? ORDER BY slot_start ASC").all(actor.id);
  else if (actor.role === "registrar" || actor.role === "dispatcher") rows = db.prepare("SELECT * FROM appointments WHERE site_id = ? ORDER BY slot_start ASC").all(actor.site_id);
  else if (actor.role === "supervisor") rows = db.prepare("SELECT * FROM appointments ORDER BY slot_start ASC").all();
  else if (actor.role === "picker") rows = db.prepare("SELECT * FROM appointments WHERE picker_id = ? ORDER BY slot_start ASC").all(actor.id);
  else denied(403, "FORBIDDEN", "当前角色不能查看预约");
  return { appointments: rows.map((r: any) => mapAppointment(r, apptExtra(db, r))) };
}

export function confirmAppointment(db: any, actor: any, id: string, requestId?: string) {
  requireRole(actor, ["registrar"]);
  const appt = loadAppointment(db, id);
  requireSite(actor, appt.site_id);
  if (appt.status !== "PENDING_CONFIRM") denied(409, "APPOINTMENT_STATE", "只有待确认的预约可以确认");
  db.prepare("UPDATE appointments SET status = 'CONFIRMED', updated_at = ? WHERE id = ? AND status = 'PENDING_CONFIRM'").run(nowIso(), id);
  auditOk(db, actor, "appointment.confirm", "appointment", id, appt.item_id, { status: "PENDING_CONFIRM" }, { status: "CONFIRMED" }, requestId);
  return { data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))) } };
}

export function updateAppointment(db: any, actor: any, id: string, body: any, requestId?: string) {
  const appt = loadAppointment(db, id);
  if (actor.role !== "resident" || appt.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能修改本人的预约");
  if (appt.status === "ASSIGNED") denied(409, "APPOINTMENT_LOCKED", "已派单的预约只能取消，不能改约");
  if (appt.status !== "PENDING_CONFIRM" && appt.status !== "CONFIRMED") denied(409, "APPOINTMENT_STATE", "当前预约状态不可改约");
  const v = validateSlot(db, { slotStart: body.slotStart, slotEnd: body.slotEnd, buildingId: body.buildingId || appt.building_id }, appt.site_id);
  if (overlappingActiveAppointments(db, actor.id, appt.site_id, v.start.ms, v.end.ms, id).length > 0) denied(409, "SLOT_CONFLICT", "改约后的时段与其他预约冲突");
  db.prepare("UPDATE appointments SET slot_start = ?, slot_end = ?, building_id = ?, route = ?, updated_at = ? WHERE id = ?").run(slotIso(v.start.dateStr, v.start.minutes), slotIso(v.end.dateStr, v.end.minutes), v.building.id, v.building.route, nowIso(), id);
  auditOk(db, actor, "appointment.reschedule", "appointment", id, appt.item_id, { slotStart: appt.slot_start, slotEnd: appt.slot_end, buildingId: appt.building_id }, { slotStart: slotIso(v.start.dateStr, v.start.minutes), slotEnd: slotIso(v.end.dateStr, v.end.minutes), buildingId: v.building.id }, requestId);
  return { data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))) } };
}

export function cancelAppointment(db: any, actor: any, id: string, body: any, requestId?: string) {
  const appt = loadAppointment(db, id);
  if (actor.role !== "resident" || appt.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能取消本人的预约");
  const reason = String(body && body.reason || "居民取消").slice(0, 200);
  if (appt.status === "PENDING_CONFIRM" || appt.status === "CONFIRMED") {
    db.prepare("UPDATE appointments SET status = 'CANCELLED', cancelled_by = ?, cancel_reason = ?, updated_at = ? WHERE id = ?").run(actor.id, reason, nowIso(), id);
    auditOk(db, actor, "appointment.cancel", "appointment", id, appt.item_id, { status: appt.status }, { status: "CANCELLED", reason }, requestId);
    return { data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))) } };
  }
  if (appt.status === "ASSIGNED") {
    const task = db.prepare("SELECT * FROM tasks WHERE appointment_id = ?").get(id) as any;
    if (!task) denied(409, "APPOINTMENT_STATE", "预约状态异常");
    if (task.status === "DEPARTED") denied(409, "ALREADY_DEPARTED", "取件员已出发，只能由调度员登记退件");
    if (task.status !== "ASSIGNED") denied(409, "APPOINTMENT_STATE", "当前预约状态不可取消");
    db.prepare("UPDATE tasks SET status = 'CANCELLED' WHERE id = ? AND status = 'ASSIGNED'").run(task.id);
    db.prepare("UPDATE appointments SET status = 'CANCELLED', cancelled_by = ?, cancel_reason = ?, updated_at = ? WHERE id = ?").run(actor.id, reason, nowIso(), id);
    auditOk(db, actor, "appointment.cancel", "appointment", id, appt.item_id, { status: "ASSIGNED", taskStatus: "ASSIGNED" }, { status: "CANCELLED", taskStatus: "CANCELLED", reason }, requestId);
    return { data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))) } };
  }
  denied(409, "APPOINTMENT_STATE", "当前预约状态不可取消");
}

export function dispatchAppointment(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["dispatcher"]);
  const appt = loadAppointment(db, id);
  requireSite(actor, appt.site_id);
  const pickerId = String(body && body.pickerId || "");
  if (appt.status === "ASSIGNED") {
    if (appt.picker_id === pickerId) {
      const remaining = db.prepare("SELECT * FROM tasks WHERE appointment_id = ?").get(id) as any;
      return { data: { appointment: mapAppointment(appt, apptExtra(db, appt)), task: remaining ? mapTask(remaining) : null, repeated: true } };
    }
    denied(409, "ALREADY_DISPATCHED", "该预约已派给其他取件员");
  }
  if (appt.status !== "CONFIRMED") denied(409, "APPOINTMENT_NOT_CONFIRMED", "只有站点已确认的预约可以派单");
  const picker = loadUser(db, pickerId);
  if (picker.role !== "picker" || !picker.active) denied(422, "PICKER_INVALID", "请选择有效的取件员");
  if (picker.site_id !== appt.site_id) denied(409, "PICKER_WRONG_SITE", "取件员不属于该站点");
  const item = loadItem(db, appt.item_id);
  if (item.status !== "ACCEPTED") denied(409, "ITEM_STATE", "物品状态不可派单");
  const start = parseSlot(appt.slot_start), end = parseSlot(appt.slot_end);
  if (!start || !end) denied(422, "SLOT_INVALID", "预约时段异常");
  const shifts = db.prepare("SELECT * FROM picker_shifts WHERE picker_id = ? AND site_id = ?").all(picker.id, appt.site_id) as any[];
  const covering = shifts.filter((s: any) => {
    const days = String(s.weekdays).split(",").map(Number);
    return days.includes(start.weekday) && Number(s.start_min) <= start.minutes && Number(s.end_min) >= end.minutes;
  });
  if (!covering.length) denied(409, "PICKER_NOT_ON_SHIFT", "该取件员在此时段没有班次");
  const shift = covering.find((s: any) => s.route === appt.route);
  if (!shift) denied(409, "ROUTE_MISMATCH", "取件员班次路线与楼牌路线不一致");
  const category = db.prepare("SELECT * FROM categories WHERE id = ?").get(item.category_id) as any;
  const weight = Number(category ? category.weight_kg : 1) * Number(item.qty);
  if (weight > Number(shift.capacity_kg)) denied(409, "CAPACITY_EXCEEDED", "物品估算重量超过班次车辆载重");
  const tasks = db.prepare("SELECT t.id, a.slot_start, a.slot_end FROM tasks t JOIN appointments a ON a.id = t.appointment_id WHERE t.picker_id = ? AND t.status IN ('ASSIGNED','DEPARTED')").all(picker.id) as any[];
  const busy = tasks.some((t: any) => Date.parse(t.slot_start) < end.ms && Date.parse(t.slot_end) > start.ms);
  if (busy) denied(409, "PICKER_BUSY", "取件员在该时段已有其他任务");
  const now = nowIso(); const taskId = newId("TK");
  db.prepare("INSERT INTO tasks (id, appointment_id, item_id, picker_id, site_id, status, assigned_at) VALUES (?,?,?,?,?, 'ASSIGNED', ?)").run(taskId, id, appt.item_id, picker.id, appt.site_id, now);
  const res = db.prepare("UPDATE appointments SET status = 'ASSIGNED', picker_id = ?, task_id = ?, updated_at = ? WHERE id = ? AND status = 'CONFIRMED' AND picker_id IS NULL").run(picker.id, taskId, now, id);
  if (Number(res.changes) !== 1) {
    db.prepare("DELETE FROM tasks WHERE id = ?").run(taskId);
    denied(409, "ALREADY_DISPATCHED", "该预约已派给其他取件员");
  }
  auditOk(db, actor, "appointment.dispatch", "appointment", id, appt.item_id, { status: "CONFIRMED", pickerId: null }, { status: "ASSIGNED", pickerId: picker.id, taskId, weightKg: weight }, requestId);
  const task = loadTask(db, taskId);
  return { status: 201, data: { appointment: mapAppointment(loadAppointment(db, id), apptExtra(db, loadAppointment(db, id))), task: mapTask(task) } };
}

function taskExtra(db: any, task: any) {
  const appt = db.prepare("SELECT * FROM appointments WHERE id = ?").get(task.appointment_id) as any;
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(task.item_id) as any;
  const resident = db.prepare("SELECT name FROM users WHERE id = ?").get(appt.resident_id) as any;
  const building = db.prepare("SELECT label FROM buildings WHERE id = ?").get(appt.building_id) as any;
  return { itemTitle: item ? item.title : null, categoryId: item ? item.category_id : null, qty: item ? item.qty : null, intent: item ? item.intent : null, itemStatus: item ? item.status : null, residentName: resident ? resident.name : null, buildingLabel: building ? building.label : appt.building_id, slotStart: appt.slot_start, slotEnd: appt.slot_end, appointmentStatus: appt.status };
}

export function listTasks(db: any, actor: any) {
  let rows: any[] = [];
  if (actor.role === "picker") rows = db.prepare("SELECT * FROM tasks WHERE picker_id = ? ORDER BY assigned_at DESC").all(actor.id);
  else if (actor.role === "dispatcher") rows = db.prepare("SELECT * FROM tasks WHERE site_id = ? ORDER BY assigned_at DESC").all(actor.site_id);
  else if (actor.role === "supervisor") rows = db.prepare("SELECT * FROM tasks ORDER BY assigned_at DESC").all();
  else denied(403, "FORBIDDEN", "当前角色不能查看取件任务");
  return { tasks: rows.map((t: any) => mapTask(t, taskExtra(db, t))) };
}

export function departTask(db: any, actor: any, id: string, requestId?: string) {
  const task = loadTask(db, id);
  if (actor.role !== "picker" || task.picker_id !== actor.id) denied(403, "FORBIDDEN", "只能办理本人的取件任务");
  if (task.status !== "ASSIGNED") denied(409, "TASK_STATE", "当前任务状态不可出发");
  const now = nowIso();
  db.prepare("UPDATE tasks SET status = 'DEPARTED', departed_at = ? WHERE id = ? AND status = 'ASSIGNED'").run(now, id);
  auditOk(db, actor, "task.depart", "task", id, task.item_id, { status: "ASSIGNED" }, { status: "DEPARTED" }, requestId);
  return { data: { task: mapTask(loadTask(db, id), taskExtra(db, loadTask(db, id))) } };
}

export function checkTask(db: any, actor: any, id: string, body: any, requestId?: string) {
  const task = loadTask(db, id);
  if (actor.role !== "picker" || task.picker_id !== actor.id) denied(403, "FORBIDDEN", "只能办理本人的取件任务");
  if (task.status !== "DEPARTED") denied(409, "TASK_STATE", "只有已出发的任务可以到场核对");
  const checkedQty = Number(body && body.checkedQty);
  const checkedCondition = String(body && body.checkedCondition || "");
  const anomalyNote = String(body && body.anomalyNote || "").trim();
  if (!Number.isInteger(checkedQty) || checkedQty < 0 || checkedQty > 20) denied(422, "VALIDATION", "核对数量须为 0-20 的整数");
  if (!CONDITIONS.includes(checkedCondition)) denied(422, "VALIDATION", "核对成色非法");
  if (anomalyNote.length > 200) denied(422, "VALIDATION", "异常说明不得超过 200 字");
  const item = loadItem(db, task.item_id);
  if (checkedQty !== item.qty && anomalyNote.length < 2) denied(422, "ANOMALY_NOTE_REQUIRED", "数量存在差异时须填写异常说明");
  const now = nowIso();
  const check = { checkedQty, checkedCondition, anomalyNote, checkedBy: actor.id, checkedAt: now };
  db.prepare("UPDATE tasks SET check_json = ? WHERE id = ?").run(JSON.stringify(check), id);
  auditOk(db, actor, "task.check", "task", id, task.item_id, null, check, requestId);
  return { data: { task: mapTask(loadTask(db, id), taskExtra(db, loadTask(db, id))) } };
}

export function confirmTask(db: any, actor: any, id: string, requestId?: string) {
  const task = loadTask(db, id);
  const appt = loadAppointment(db, task.appointment_id);
  if (actor.role !== "resident" || appt.resident_id !== actor.id) denied(403, "FORBIDDEN", "只能确认本人的取件交接");
  if (task.status !== "DEPARTED") denied(409, "TASK_STATE", "当前任务状态不可确认交接");
  if (!task.check_json) denied(409, "CHECK_REQUIRED", "取件员尚未完成到场核对");
  const item = loadItem(db, task.item_id);
  if (item.status !== "ACCEPTED") denied(409, "ITEM_STATE", "物品状态不可完成交接");
  const now = nowIso();
  const check = JSON.parse(task.check_json);
  const registration = snapshotRow(db, item.id);
  const handover = { taskId: id, appointmentId: appt.id, itemId: item.id, pickerId: task.picker_id, residentId: appt.resident_id, check, registrationSnapshot: registration ? registration.snapshot : null, confirmedBy: actor.id, confirmedAt: now };
  const res = db.prepare("UPDATE items SET status = 'PENDING_MATCH', updated_at = ? WHERE id = ? AND status = 'ACCEPTED'").run(now, item.id);
  if (Number(res.changes) !== 1) denied(409, "ITEM_STATE", "物品状态不可完成交接");
  db.prepare("UPDATE tasks SET status = 'COMPLETED', completed_at = ?, handover_json = ? WHERE id = ? AND status = 'DEPARTED'").run(now, JSON.stringify(handover), id);
  db.prepare("UPDATE appointments SET status = 'COMPLETED', updated_at = ? WHERE id = ?").run(now, appt.id);
  auditOk(db, actor, "task.handover", "task", id, item.id, { itemStatus: "ACCEPTED", taskStatus: "DEPARTED" }, { itemStatus: "PENDING_MATCH", taskStatus: "COMPLETED", handover }, requestId);
  const t = loadTask(db, id);
  return { data: { task: mapTask(t, taskExtra(db, t)), item: mapItem(loadItem(db, item.id)) } };
}

export function returnTask(db: any, actor: any, id: string, body: any, requestId?: string) {
  requireRole(actor, ["dispatcher"]);
  const task = loadTask(db, id);
  requireSite(actor, task.site_id);
  if (task.status === "ASSIGNED") denied(409, "NOT_DEPARTED", "取件员尚未出发，应由居民取消预约");
  if (task.status !== "DEPARTED") denied(409, "TASK_STATE", "只有已出发的任务可以登记退件");
  const reason = String(body && body.reason || "").trim();
  if (reason.length < 2 || reason.length > 200) denied(422, "VALIDATION", "退件原因须为 2-200 个字");
  const now = nowIso();
  db.prepare("UPDATE tasks SET status = 'RETURNED', returned_at = ?, return_reason = ? WHERE id = ? AND status = 'DEPARTED'").run(now, reason, id);
  db.prepare("UPDATE appointments SET status = 'CANCELLED', cancelled_by = ?, cancel_reason = ?, updated_at = ? WHERE id = ?").run(actor.id, "取件退件：" + reason, now, task.appointment_id);
  auditOk(db, actor, "task.return", "task", id, task.item_id, { taskStatus: "DEPARTED", appointmentStatus: "ASSIGNED" }, { taskStatus: "RETURNED", appointmentStatus: "CANCELLED", reason }, requestId);
  const t = loadTask(db, id);
  const a = loadAppointment(db, t.appointment_id);
  return { data: { task: mapTask(t, taskExtra(db, t)), appointment: mapAppointment(a, apptExtra(db, a)), item: mapItem(loadItem(db, t.item_id)) } };
}
