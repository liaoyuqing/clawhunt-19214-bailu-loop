// 确定性合成种子：所有人物、站点、物品、照片与金额均为本单原创虚构，不含任何真实数据。
export const SEED_AT = "2026-11-15T02:00:00.000Z";

export const SITES = [
  { id: "S1", name: "青苇苑站" },
  { id: "S2", name: "白鹭湾站" },
  { id: "S3", name: "芦苇荡站" },
];

export const CATEGORIES = [
  { id: "books", name: "书籍", basePoints: 10, weightKg: 3 },
  { id: "clothing", name: "衣物", basePoints: 6, weightKg: 2 },
  { id: "home", name: "家居小件", basePoints: 8, weightKg: 4 },
  { id: "toys", name: "玩具", basePoints: 5, weightKg: 1 },
  { id: "digital", name: "数码配件", basePoints: 12, weightKg: 1 },
  { id: "sports", name: "运动器材", basePoints: 9, weightKg: 5 },
];

export const RECEIVERS = [
  { id: "V01", name: "青禾阅览室", categories: ["books", "toys"], quota: 40 },
  { id: "V02", name: "暖流衣橱", categories: ["clothing", "home"], quota: 40 },
  { id: "V03", name: "绿芽工坊", categories: ["digital", "sports"], quota: 40 },
];

export const BUILDINGS = [
  { id: "S1-E1", siteId: "S1", label: "青苇苑1号楼", route: "东线" },
  { id: "S1-E2", siteId: "S1", label: "青苇苑3号楼", route: "东线" },
  { id: "S1-W1", siteId: "S1", label: "青苇苑5号楼", route: "西线" },
  { id: "S1-W2", siteId: "S1", label: "青苇苑7号楼", route: "西线" },
  { id: "S2-E1", siteId: "S2", label: "白鹭湾2号楼", route: "东线" },
  { id: "S2-E2", siteId: "S2", label: "白鹭湾6号楼", route: "东线" },
  { id: "S3-E1", siteId: "S3", label: "芦苇荡4号楼", route: "东线" },
  { id: "S3-E2", siteId: "S3", label: "芦苇荡8号楼", route: "东线" },
];

export const SHIFTS = [
  { id: "SH-P01", pickerId: "U-P01", siteId: "S1", route: "东线", capacityKg: 20, weekdays: "1,2,3,4,5,6,7", startMin: 480, endMin: 1200 },
  { id: "SH-P02", pickerId: "U-P02", siteId: "S1", route: "东线", capacityKg: 25, weekdays: "1,2,3,4,5,6,7", startMin: 480, endMin: 1200 },
  { id: "SH-P03", pickerId: "U-P03", siteId: "S1", route: "西线", capacityKg: 20, weekdays: "1,2,3,4,5,6,7", startMin: 480, endMin: 1200 },
  { id: "SH-P04", pickerId: "U-P04", siteId: "S2", route: "东线", capacityKg: 30, weekdays: "1,2,3,4,5,6,7", startMin: 480, endMin: 1200 },
];

export const RESIDENT_NAMES = [
  "青禾", "白榆", "知微", "南乔", "小满", "星野", "云舒", "竹秋",
  "清和", "听澜", "拾光", "安禾", "九月", "望舒", "景明", "春浅",
  "溪午", "砚秋", "扶苏", "栖迟", "朝颜", "鹿鸣", "松月", "晏清",
];

export function buildUsers() {
  const users: any[] = [];
  users.push({ id: "U-S01", name: "沈知远", role: "supervisor", siteId: null, receiverId: null });
  users.push({ id: "U-S02", name: "顾清和", role: "supervisor", siteId: null, receiverId: null });
  users.push({ id: "U-G01", name: "程知夏", role: "registrar", siteId: "S1", receiverId: null });
  users.push({ id: "U-G02", name: "陆含章", role: "registrar", siteId: "S2", receiverId: null });
  users.push({ id: "U-G03", name: "温以宁", role: "registrar", siteId: "S3", receiverId: null });
  users.push({ id: "U-D01", name: "方有光", role: "dispatcher", siteId: "S1", receiverId: null });
  users.push({ id: "U-D02", name: "祁远", role: "dispatcher", siteId: "S2", receiverId: null });
  users.push({ id: "U-D03", name: "林近", role: "dispatcher", siteId: "S3", receiverId: null });
  users.push({ id: "U-P01", name: "赵川", role: "picker", siteId: "S1", receiverId: null });
  users.push({ id: "U-P02", name: "钱舟", role: "picker", siteId: "S1", receiverId: null });
  users.push({ id: "U-P03", name: "孙岸", role: "picker", siteId: "S1", receiverId: null });
  users.push({ id: "U-P04", name: "李湾", role: "picker", siteId: "S2", receiverId: null });
  users.push({ id: "U-V01", name: "周禾", role: "receiver", siteId: null, receiverId: "V01" });
  users.push({ id: "U-V02", name: "许棉", role: "receiver", siteId: null, receiverId: "V02" });
  users.push({ id: "U-V03", name: "秦拓", role: "receiver", siteId: null, receiverId: "V03" });
  for (let i = 1; i <= 24; i++) {
    const num = i < 10 ? "0" + i : String(i);
    const site = i <= 8 ? "S1" : i <= 16 ? "S2" : "S3";
    users.push({ id: "U-R" + num, name: RESIDENT_NAMES[i - 1], role: "resident", siteId: site, receiverId: null });
  }
  return users;
}

export const RULE_V1 = {
  categoryBase: { books: 10, clothing: 6, home: 8, toys: 5, digital: 12, sports: 9 },
  conditionFactors: { NEW: 150, GOOD: 100, FAIR: 60 },
  formula: "floor(categoryBase * qty * conditionFactor / 100)",
};

const TITLES: Record<string, string[]> = {
  books: ["旧版文学年鉴", "社区读书会合订本", "儿童科普旧刊"],
  clothing: ["藏青灯芯绒外套", "灰色针织围巾", "帆布工装马甲"],
  home: ["藤编收纳篮", "陶瓷马克杯", "亚麻桌布"],
  toys: ["木制拼图盒", "布偶小狐狸", "积木轨道套装"],
  digital: ["有线 USB 扩展坞", "旧款机械键盘", "便携蓝牙音箱"],
  sports: ["碳素羽毛球拍", "瑜伽垫", "跳绳训练组"],
};

const CAT_IDS = ["books", "clothing", "home", "toys", "digital", "sports"];
const CONDITIONS = ["GOOD", "FAIR", "NEW"];

function at(minutes: number): string { return new Date(Date.parse(SEED_AT) + minutes * 60000).toISOString(); }

function receiverFor(category: string): string {
  for (const r of RECEIVERS) if (r.categories.includes(category)) return r.id;
  return "V01";
}

export function seedDatabase(db: any) {
  const ins = (sql: string, ...args: any[]) => db.prepare(sql).run(...args);
  for (const s of SITES) ins("INSERT INTO sites (id, name) VALUES (?, ?)", s.id, s.name);
  for (const c of CATEGORIES) ins("INSERT INTO categories (id, name, base_points, weight_kg, allowed) VALUES (?, ?, ?, ?, 1)", c.id, c.name, c.basePoints, c.weightKg);
  for (const r of RECEIVERS) ins("INSERT INTO receivers (id, name, categories_json, quota, active) VALUES (?, ?, ?, ?, 1)", r.id, r.name, JSON.stringify(r.categories), r.quota);
  for (const b of BUILDINGS) ins("INSERT INTO buildings (id, site_id, label, route) VALUES (?, ?, ?, ?)", b.id, b.siteId, b.label, b.route);
  for (const s of SHIFTS) ins("INSERT INTO picker_shifts (id, picker_id, site_id, route, capacity_kg, weekdays, start_min, end_min) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", s.id, s.pickerId, s.siteId, s.route, s.capacityKg, s.weekdays, s.startMin, s.endMin);
  const users = buildUsers();
  for (const u of users) ins("INSERT INTO users (id, name, role, site_id, receiver_id, active) VALUES (?, ?, ?, ?, ?, 1)", u.id, u.name, u.role, u.siteId, u.receiverId);
  ins("INSERT INTO point_rules (version, body_json, created_by, created_at, active) VALUES (?, ?, ?, ?, 1)", "v1", JSON.stringify(RULE_V1), "U-S01", at(0));

  const balances: Record<string, number> = {};
  const addBalance = (userId: string, delta: number) => { balances[userId] = (balances[userId] || 0) + delta; };
  let plSeq = 0;
  const ledger = (userId: string, delta: number, kind: string, itemId: string, reason: string, requestKey: string, actorId: string, createdAt: string, ruleVersion: string | null) => {
    plSeq += 1;
    const id = "PL-S" + (plSeq < 10 ? "00" + plSeq : plSeq < 100 ? "0" + plSeq : String(plSeq));
    ins("INSERT INTO points_ledger (id, user_id, delta, kind, ref_type, ref_id, reason, rule_version, request_key, actor_id, created_at) VALUES (?, ?, ?, ?, 'item', ?, ?, ?, ?, ?, ?)", id, userId, delta, kind, itemId, reason, ruleVersion, requestKey, actorId, createdAt);
    addBalance(userId, delta);
    return id;
  };

  const audit = (entry: any) => {
    ins("INSERT INTO audit (actor_id, actor_role, action, object_type, object_id, item_id, before_json, after_json, request_id, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OK', ?)",
      entry.actorId, entry.actorRole, entry.action, entry.objectType || "item", entry.objectId || null, entry.itemId || null,
      entry.before === undefined ? null : JSON.stringify(entry.before), entry.after === undefined ? null : JSON.stringify(entry.after), entry.requestId || null, entry.createdAt);
  };

  const calc = (categoryId: string, condition: string, qty: number) => Math.floor((RULE_V1.categoryBase[categoryId] * qty * RULE_V1.conditionFactors[condition]) / 100);
  const registrar = (site: string) => site === "S1" ? "U-G01" : site === "S2" ? "U-G02" : "U-G03";
  const receiverUser = (rid: string) => rid === "V01" ? "U-V01" : rid === "V02" ? "U-V02" : "U-V03";

  for (let i = 1; i <= 58; i++) {
    const id = "I-H-" + (i < 10 ? "00" + i : i < 100 ? "0" + i : String(i));
    const residentIdx = ((i - 1) % 24) + 1;
    const residentId = "U-R" + (residentIdx < 10 ? "0" + residentIdx : String(residentIdx));
    const residentSite = residentIdx <= 8 ? "S1" : residentIdx <= 16 ? "S2" : "S3";
    const category = CAT_IDS[(i - 1) % 6];
    const condition = CONDITIONS[(i - 1) % 3];
    const qty = (i % 3) + 1;
    const title = TITLES[category][(i - 1) % 3];
    const isExchange = i >= 49 && i <= 54;
    const intent = isExchange ? "EXCHANGE" : "DONATE";
    const created = at(i * 60);
    const submitResident = residentId;
    let status = "RECEIVED";
    let rejectReason: string | null = null;
    if (i >= 23 && i <= 32) status = "MATCHED";
    else if (i >= 33 && i <= 40) status = "IN_TRANSIT";
    else if (i >= 41 && i <= 46) status = "AWAITING_REINSPECTION";
    else if (i >= 47 && i <= 48) status = "DISPUTED";
    else if (i >= 49 && i <= 54) status = "EXCHANGED";
    else if (i >= 55) status = "REJECTED";
    rejectReason = i >= 55 ? "不符合目录收件范围，含个人信息的旧证件请自行销毁" : null;
    ins("INSERT INTO items (id, resident_id, site_id, category_id, title, qty, condition, intent, description, status, reject_reason, return_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, residentId, residentSite, category, title, qty, condition, intent, "合成历史条目：" + title + "，来源为虚构居民家庭旧物。", status, rejectReason, i >= 41 && i <= 46 ? 1 : 0, created, created);
    audit({ actorId: submitResident, actorRole: "resident", action: "item.create", objectId: id, itemId: id, after: { status: "SUBMITTED" }, requestId: "seed-item-" + i, createdAt: created });

    if (status === "REJECTED") {
      const rejectedAt = at(i * 60 + 40);
      audit({ actorId: registrar(residentSite), actorRole: "registrar", action: "item.reject", objectId: id, itemId: id, before: { status: "SUBMITTED" }, after: { status: "REJECTED", reason: rejectReason }, requestId: "seed-reject-" + i, createdAt: rejectedAt });
      continue;
    }

    const acceptedAt = at(i * 60 + 30);
    const snapshot = { itemId: id, residentId, siteId: residentSite, categoryId: category, title, qty, condition, intent, description: "合成历史条目：" + title + "，来源为虚构居民家庭旧物。", photos: [], acceptedBy: registrar(residentSite), acceptedAt };
    ins("INSERT INTO item_snapshots (item_id, snapshot_json, accepted_by, accepted_at, request_id) VALUES (?, ?, ?, ?, ?)", id, JSON.stringify(snapshot), registrar(residentSite), acceptedAt, "seed-accept-" + i);
    audit({ actorId: registrar(residentSite), actorRole: "registrar", action: "item.accept", objectId: id, itemId: id, before: { status: "SUBMITTED" }, after: { status: "ACCEPTED" }, requestId: "seed-accept-" + i, createdAt: acceptedAt });

    if (isExchange) {
      const dealIdx = Math.floor((i - 49) / 2) + 1;
      const dealId = "EXD-" + (dealIdx < 10 ? "0" + dealIdx : dealIdx);
      const offerId = "EXO-" + (dealIdx < 10 ? "0" + dealIdx : dealIdx);
      if ((i - 49) % 2 === 0) {
        const partnerIdx = ((i) % 24) + 1;
        const partnerId = "U-R" + (partnerIdx < 10 ? "0" + partnerIdx : String(partnerIdx));
        const dealtAt = at(i * 60 + 120);
        ins("INSERT INTO exchange_offers (id, item_a, item_b, proposer_id, partner_id, status, created_at, closed_at, deal_id) VALUES (?, ?, ?, ?, ?, 'DEAL', ?, ?, ?)", offerId, id, "I-H-0" + (i + 1), residentId, partnerId, at(i * 60 + 90), dealtAt, dealId);
        ins("INSERT INTO exchange_deals (id, offer_id, created_at) VALUES (?, ?, ?)", dealId, offerId, dealtAt);
        ins("INSERT INTO exchange_deal_items (item_id, deal_id, side) VALUES (?, ?, 'A')", id, dealId);
        ins("INSERT INTO exchange_deal_items (item_id, deal_id, side) VALUES (?, ?, 'B')", "I-H-0" + (i + 1), dealId);
        audit({ actorId: residentId, actorRole: "resident", action: "exchange.propose", objectId: offerId, itemId: id, after: { status: "PENDING" }, requestId: "seed-exchange-" + i, createdAt: at(i * 60 + 90) });
        audit({ actorId: partnerId, actorRole: "resident", action: "exchange.deal", objectId: offerId, itemId: id, before: { offer: "PENDING" }, after: { dealId, items: [id, "I-H-0" + (i + 1)] }, requestId: "seed-exchange-deal-" + i, createdAt: dealtAt });
      }
      const awardedAt = at(i * 60 + 125);
      const delta = calc(category, condition, qty);
      ledger(residentId, delta, "EARN", id, "置换成交发分", "seed-item-" + id + "-earn", "U-S02", awardedAt, "v1");
      audit({ actorId: "U-S02", actorRole: "supervisor", action: "points.award", objectId: id, itemId: id, before: null, after: { delta, kind: "EARN", basis: "exchange" }, requestId: "seed-earn-" + i, createdAt: awardedAt });
      continue;
    }

    // 48 条历史流转：每条都有接收方匹配记录
    const receiverId = receiverFor(category);
    const matchedAt = at(i * 60 + 60);
    const matchedBy = i === 23 ? "U-S01" : registrar(residentSite);
    const transitAt = status === "MATCHED" ? null : at(i * 60 + 75);
    const receivedAt = (status === "RECEIVED" || status === "AWAITING_REINSPECTION" || status === "DISPUTED") ? at(i * 60 + 90) : null;
    ins("INSERT INTO receiver_assignments (item_id, receiver_id, matched_by, matched_at, transit_at, received_at) VALUES (?, ?, ?, ?, ?, ?)", id, receiverId, matchedBy, matchedAt, transitAt, receivedAt);
    audit({ actorId: matchedBy, actorRole: i === 23 ? "supervisor" : "registrar", action: "item.match", objectId: id, itemId: id, before: { status: "PENDING_MATCH" }, after: { status: "MATCHED", receiverId }, requestId: "seed-match-" + i, createdAt: matchedAt });
    if (transitAt) audit({ actorId: registrar(residentSite), actorRole: "registrar", action: "item.transit", objectId: id, itemId: id, before: { status: "MATCHED" }, after: { status: "IN_TRANSIT" }, requestId: "seed-transit-" + i, createdAt: transitAt });
    if (receivedAt) {
      audit({ actorId: receiverUser(receiverId), actorRole: "receiver", action: "item.receive", objectId: id, itemId: id, before: { status: "IN_TRANSIT" }, after: { status: "RECEIVED" }, requestId: "seed-receive-" + i, createdAt: receivedAt });
      const delta = calc(category, condition, qty);
      const awardedAt = at(i * 60 + 95);
      ledger(residentId, delta, "EARN", id, "验收发分", "seed-item-" + id + "-earn", registrar(residentSite), awardedAt, "v1");
      audit({ actorId: registrar(residentSite), actorRole: "registrar", action: "points.award", objectId: id, itemId: id, before: null, after: { delta, kind: "EARN" }, requestId: "seed-earn-" + i, createdAt: awardedAt });
    }
    if (i >= 41 && i <= 46) {
      const disputeId = "DSP-S" + (i - 40);
      const openedAt = at(i * 60 + 100);
      const ruledAt = at(i * 60 + 130);
      ins("INSERT INTO disputes (id, item_id, opened_by, opener_role, reason, status, outcome, ruled_by, ruled_at, rule_note, created_at) VALUES (?, ?, ?, 'resident', ?, 'CLOSED', 'RETURN', 'U-S02', ?, ?, ?)", disputeId, id, residentId, "合成历史争议：签收后发现与描述明显不符，附合成说明一张。", ruledAt, "退回居民并冲正积分", openedAt);
      ins("INSERT INTO reverse_handovers (item_id, dispute_id, receiver_id, resident_id, created_by, created_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)", id, disputeId, receiverId, residentId, "U-S02", ruledAt, "退回居民并冲正积分");
      ledger(residentId, -calc(category, condition, qty), "REVERSAL", id, "退回冲正", "seed-item-" + id + "-reversal", "U-S02", ruledAt, "v1");
      audit({ actorId: residentId, actorRole: "resident", action: "dispute.open", objectId: disputeId, itemId: id, after: { status: "OPEN" }, requestId: "seed-dispute-" + i, createdAt: openedAt });
      audit({ actorId: "U-S02", actorRole: "supervisor", action: "dispute.rule", objectId: disputeId, itemId: id, before: { item: "DISPUTED", dispute: "OPEN" }, after: { outcome: "RETURN", item: "AWAITING_REINSPECTION" }, requestId: "seed-rule-" + i, createdAt: ruledAt });
    }
    if (i >= 47 && i <= 48) {
      const disputeId = "DSP-S" + (i - 40);
      const openedAt = at(i * 60 + 100);
      ins("INSERT INTO disputes (id, item_id, opened_by, opener_role, reason, status, outcome, ruled_by, ruled_at, rule_note, created_at) VALUES (?, ?, ?, 'resident', ?, 'OPEN', NULL, NULL, NULL, NULL, ?)", disputeId, id, residentId, "合成历史争议：签收后发现物品有未注明的磨损，附合成说明一张。", openedAt);
      audit({ actorId: residentId, actorRole: "resident", action: "dispute.open", objectId: disputeId, itemId: id, after: { status: "OPEN" }, requestId: "seed-dispute-" + i, createdAt: openedAt });
    }
  }

  for (const u of users) ins("INSERT INTO point_accounts (user_id, balance, updated_at) VALUES (?, ?, ?)", u.id, balances[u.id] || 0, at(0));
}