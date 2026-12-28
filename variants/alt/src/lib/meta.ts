import { activeRule } from "./rules";
import { addDaysStr, daySlots, shanghaiDateStr } from "./time";

export function buildMeta(db: any) {
  const now = new Date();
  const dates = [0, 1, 2].map((d) => addDaysStr(shanghaiDateStr(now), d));
  const slots = dates.map((d) => ({ date: d, slots: daySlots(d) }));
  const sites = (db.prepare("SELECT id, name FROM sites ORDER BY id").all() as any[]).map((s: any) => ({ id: s.id, name: s.name }));
  const categories = (db.prepare("SELECT id, name, base_points, weight_kg FROM categories WHERE allowed = 1 ORDER BY rowid").all() as any[]).map((c: any) => ({ id: c.id, name: c.name, basePoints: c.base_points, weightKg: c.weight_kg }));
  const buildings = (db.prepare("SELECT id, site_id, label, route FROM buildings ORDER BY id").all() as any[]).map((b: any) => ({ id: b.id, siteId: b.site_id, label: b.label, route: b.route }));
  const receiverRows = db.prepare("SELECT * FROM receivers ORDER BY id").all() as any[];
  const receivers = receiverRows.map((r: any) => {
    const used = Number((db.prepare("SELECT COUNT(*) AS n FROM receiver_assignments ra JOIN items i ON i.id = ra.item_id WHERE ra.receiver_id = ? AND i.status IN ('MATCHED','IN_TRANSIT','RECEIVED','DISPUTED')").get(r.id) as any).n);
    let cats: string[] = [];
    try { cats = JSON.parse(r.categories_json); } catch (e) {}
    return { id: r.id, name: r.name, categories: cats, quota: r.quota, used, remaining: Math.max(0, Number(r.quota) - used) };
  });
  const pickerRows = db.prepare("SELECT id, name, site_id FROM users WHERE role = 'picker' AND active = 1 ORDER BY id").all() as any[];
  const pickers = pickerRows.map((p: any) => {
    const shifts = (db.prepare("SELECT * FROM picker_shifts WHERE picker_id = ?").all(p.id) as any[]).map((s: any) => ({ id: s.id, siteId: s.site_id, route: s.route, capacityKg: s.capacity_kg, weekdays: String(s.weekdays).split(",").map(Number), startMin: s.start_min, endMin: s.end_min }));
    return { id: p.id, name: p.name, siteId: p.site_id, shifts };
  });
  const statuses = {
    item: ["SUBMITTED", "REJECTED", "ACCEPTED", "PENDING_MATCH", "MATCHED", "IN_TRANSIT", "RECEIVED", "DISPUTED", "AWAITING_REINSPECTION", "EXCHANGED"],
    appointment: ["PENDING_CONFIRM", "CONFIRMED", "ASSIGNED", "COMPLETED", "CANCELLED"],
    task: ["ASSIGNED", "DEPARTED", "COMPLETED", "RETURNED", "CANCELLED"],
  };
  return {
    sites, categories, buildings, receivers, pickers, slots, dates, rule: activeRule(db), statuses,
    forbiddenTerms: ["食品", "药品", "处方", "打火机", "酒精", "危险品", "身份证", "银行卡", "手机号", "护照", "开封"],
    disputeWindowHours: 72,
  };
}
