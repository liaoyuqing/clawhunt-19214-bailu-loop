// 黑盒流程夹具：全部经公开 HTTP 契约完成，不读取被测源码或数据库。
import { assert, unique, nextSlot, expectedDelta } from "./helpers.mjs";

export const REGISTRAR = "U-G01";
export const DISPATCHER = "U-D01";
export const STAFF = {
  S1: { registrar: "U-G01", dispatcher: "U-D01", picker: "U-P01", buildingId: "S1-E1" },
  S2: { registrar: "U-G02", dispatcher: "U-D02", picker: "U-P04", buildingId: "S2-E1" },
  S3: { registrar: "U-G03", dispatcher: "U-D03", picker: "U-P04", buildingId: "S3-E1" },
};
export function siteOfResident(resident) {
  const n = Number(String(resident).replace(/\D/g, ""));
  return n <= 8 ? "S1" : n <= 16 ? "S2" : "S3";
}
export const SUPERVISOR_1 = "U-S01";
export const SUPERVISOR_2 = "U-S02";

export async function createItem(api, resident, spec) {
  const body = Object.assign({ title: "合成物品" + unique(""), categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", description: "独立验收用合成物品，不含真实信息" }, spec, { requestId: unique("it") });
  return api.call(resident, "POST", "/api/items", body);
}

export async function acceptItem(api, itemId, registrar = REGISTRAR) {
  return api.call(registrar, "POST", "/api/items/" + itemId + "/accept", { requestId: unique("ac") });
}

export function receiverUserFor(receiverId) { return "U-" + receiverId; }
export function receiverFor(meta, categoryId) {
  const r = meta.receivers.find((x) => x.categories.includes(categoryId));
  if (!r) throw new Error("元数据中无匹配接收方：" + categoryId);
  return r;
}

export async function pushToPendingMatch(api, meta, resident, spec, opts = {}) {
  const created = await createItem(api, resident, spec);
  assert(created.status === 201, "登记应返回 201，实际 " + created.status + " " + JSON.stringify(created.body).slice(0, 160));
  const itemId = created.body.item.id;
  const site = siteOfResident(resident);
  const staff = STAFF[site];
  const acc = await acceptItem(api, itemId, opts.registrar || staff.registrar);
  assert(acc.status === 200, "受理应返回 200，实际 " + acc.status);
  const slot = opts.slot || nextSlot(meta);
  const book = await api.call(resident, "POST", "/api/items/" + itemId + "/appointments", { slotStart: slot.start, slotEnd: slot.end, buildingId: opts.buildingId || staff.buildingId, requestId: unique("bk") });
  assert(book.status === 201, "预约应返回 201，实际 " + book.status + " " + JSON.stringify(book.body).slice(0, 160));
  const appointmentId = book.body.appointment.id;
  const conf = await api.call(opts.confirmer || staff.registrar, "POST", "/api/appointments/" + appointmentId + "/confirm", { requestId: unique("cf") });
  assert(conf.status === 200, "站点确认应返回 200，实际 " + conf.status);
  const pickerId = opts.pickerId || staff.picker;
  const disp = await api.call(opts.dispatcher || staff.dispatcher, "POST", "/api/appointments/" + appointmentId + "/dispatch", { pickerId, requestId: unique("ds") });
  assert(disp.status === 201, "派单应返回 201，实际 " + disp.status + " " + JSON.stringify(disp.body).slice(0, 160));
  const taskId = disp.body.task.id;
  const dep = await api.call(pickerId, "POST", "/api/tasks/" + taskId + "/depart", { requestId: unique("dp") });
  assert(dep.status === 200, "出发应返回 200，实际 " + dep.status);
  const chk = await api.call(pickerId, "POST", "/api/tasks/" + taskId + "/check", { checkedQty: created.body.item.qty, checkedCondition: created.body.item.condition, anomalyNote: "", requestId: unique("ck") });
  assert(chk.status === 200, "到场核对应返回 200，实际 " + chk.status);
  const hc = await api.call(resident, "POST", "/api/tasks/" + taskId + "/confirm", { requestId: unique("hc") });
  assert(hc.status === 200, "双方确认交接应返回 200，实际 " + hc.status + " " + JSON.stringify(hc.body).slice(0, 160));
  return { itemId, appointmentId, taskId, slot, item: created.body.item };
}

export async function pushToReceived(api, meta, resident, spec, opts = {}) {
  const flow = await pushToPendingMatch(api, meta, resident, spec, opts);
  const staff = STAFF[siteOfResident(resident)];
  const categoryId = spec.categoryId || "home";
  const rec = receiverFor(meta, categoryId);
  const mat = await api.call(opts.matcher || staff.registrar, "POST", "/api/items/" + flow.itemId + "/match", { receiverId: rec.id, requestId: unique("mt") });
  assert(mat.status === 200, "匹配应返回 200，实际 " + mat.status + " " + JSON.stringify(mat.body).slice(0, 160));
  const tr = await api.call(opts.transitBy || staff.registrar, "POST", "/api/items/" + flow.itemId + "/transit", { requestId: unique("tr") });
  assert(tr.status === 200, "交运应返回 200，实际 " + tr.status);
  const rvUser = receiverUserFor(rec.id);
  const rv = await api.call(rvUser, "POST", "/api/items/" + flow.itemId + "/receive", { requestId: unique("rc") });
  assert(rv.status === 200, "签收应返回 200，实际 " + rv.status + " " + JSON.stringify(rv.body).slice(0, 160));
  return Object.assign({}, flow, { receiverId: rec.id, receiverUserId: rvUser });
}

export async function pushToAwarded(api, meta, resident, spec, opts = {}) {
  const flow = await pushToReceived(api, meta, resident, spec, opts);
  const before = await api.call(resident, "GET", "/api/points");
  const rule = meta.rule;
  const delta = expectedDelta(rule, spec.categoryId || "home", spec.condition || "GOOD", spec.qty || 1);
  const sid = siteOfResident(resident);
  const aw = await api.call(opts.awarder || STAFF[sid].registrar, "POST", "/api/items/" + flow.itemId + "/award", { requestId: unique("aw") });
  assert(aw.status === 201, "验收发分应返回 201，实际 " + aw.status + " " + JSON.stringify(aw.body).slice(0, 160));
  const after = await api.call(resident, "GET", "/api/points");
  return Object.assign({}, flow, { award: aw.body, delta, beforeBalance: before.body.balance, afterBalance: after.body.balance });
}

export async function openDispute(api, who, itemId, reason, photos = []) {
  const fd = new FormData();
  fd.append("reason", reason);
  for (let i = 0; i < photos.length; i++) fd.append("photos", new Blob([photos[i]], { type: "image/jpeg" }), "evidence-" + i + ".jpg");
  fd.append("requestId", unique("dsp"));
  return api.call(who, "POST", "/api/items/" + itemId + "/disputes", fd);
}

export async function getItem(api, who, itemId) { return api.call(who, "GET", "/api/items/" + itemId); }
export async function getPoints(api, who) { return api.call(who, "GET", "/api/points"); }