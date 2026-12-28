// 03 进阶功能：置换并发、争议举证与时限、回避裁定、退回冲正、调整单、规则版本、角色与审计
import { beforeAll, test, expect } from "vitest";
import { createClient, getMeta, unique, nextSlot, expectedDelta, makeJpeg, assert, assertError } from "./helpers.mjs";
import { createItem, acceptItem, pushToPendingMatch, pushToReceived, pushToAwarded, openDispute } from "./flow.mjs";

const api = createClient();
let meta;

beforeAll(async () => {
  meta = await getMeta(api);
  for (const id of ["U-R01", "U-R02", "U-R05", "U-R06", "U-R07", "U-R11", "U-R12", "U-R13", "U-R14", "U-R19", "U-R20", "U-R21", "U-G01", "U-G02", "U-D01", "U-D02", "U-P01", "U-P04", "U-V01", "U-V02", "U-S01", "U-S02"]) await api.login(id);
});

async function pointsOf(who) { return (await api.call(who, "GET", "/api/points")).body; }

test("API-16 置换：双方确认同事务成交、并发只成一单、锁定件禁另配", async () => {
  const b11 = (await pointsOf("U-R11")).balance;
  const b12 = (await pointsOf("U-R12")).balance;
  const X = await pushToPendingMatch(api, meta, "U-R11", { categoryId: "books", qty: 1, condition: "GOOD", intent: "EXCHANGE", title: "置换测试旧书甲" });
  const Y = await pushToPendingMatch(api, meta, "U-R12", { categoryId: "toys", qty: 2, condition: "NEW", intent: "EXCHANGE", title: "置换测试旧积木乙" });
  const o1 = await api.call("U-R11", "POST", "/api/exchanges", { itemId: X.itemId, targetItemId: Y.itemId, requestId: unique("ex") });
  expect(o1.status).toBe(201);
  const offerId = o1.body.offer.id;
  const stranger = await api.call("U-R13", "POST", "/api/exchanges/" + offerId + "/confirm", { requestId: unique("ex") });
  assertError(stranger, 403, "NOT_PARTNER", "第三人确认邀约");
  const proposerConfirm = await api.call("U-R11", "POST", "/api/exchanges/" + offerId + "/confirm", { requestId: unique("ex") });
  assertError(proposerConfirm, 403, "NOT_PARTNER", "发起人确认邀约");
  const deal1 = await api.call("U-R12", "POST", "/api/exchanges/" + offerId + "/confirm", { requestId: unique("ex") });
  expect(deal1.status).toBe(201);
  const dealId = deal1.body.deal.id;
  expect(deal1.body.offer.status).toBe("DEAL");
  const dX = await api.call("U-R11", "GET", "/api/items/" + X.itemId);
  const dY = await api.call("U-R12", "GET", "/api/items/" + Y.itemId);
  expect(dX.body.item.status).toBe("EXCHANGED");
  expect(dY.body.item.status).toBe("EXCHANGED");
  const deltaX = expectedDelta(meta.rule, "books", "GOOD", 1);
  const deltaY = expectedDelta(meta.rule, "toys", "NEW", 2);
  const p11 = await pointsOf("U-R11");
  const p12 = await pointsOf("U-R12");
  expect(p11.balance).toBe(b11 + deltaX);
  expect(p12.balance).toBe(b12 + deltaY);
  const repeat = await api.call("U-R12", "POST", "/api/exchanges/" + offerId + "/confirm", { requestId: unique("ex") });
  expect(repeat.status).toBe(200);
  expect(repeat.body.deal.id).toBe(dealId);
  expect(repeat.body.repeated).toBe(true);
  const p11r = await pointsOf("U-R11");
  expect(p11r.balance).toBe(b11 + deltaX);
  const rematch = await api.call("U-G02", "POST", "/api/items/" + X.itemId + "/match", { receiverId: "V01", requestId: unique("mt") });
  expect(rematch.status).toBe(409);
  // 并发：同一件物品同时向两人发邀约，并发确认只成一单
  const W = await pushToPendingMatch(api, meta, "U-R11", { categoryId: "digital", qty: 1, condition: "GOOD", intent: "EXCHANGE", title: "并发置换旧音箱丙" });
  const V = await pushToPendingMatch(api, meta, "U-R12", { categoryId: "sports", qty: 1, condition: "GOOD", intent: "EXCHANGE", title: "并发置换旧球拍丁" });
  const U = await pushToPendingMatch(api, meta, "U-R13", { categoryId: "clothing", qty: 1, condition: "GOOD", intent: "EXCHANGE", title: "并发置换旧围巾戊" });
  const o2 = await api.call("U-R11", "POST", "/api/exchanges", { itemId: W.itemId, targetItemId: V.itemId, requestId: unique("ex") });
  const o3 = await api.call("U-R11", "POST", "/api/exchanges", { itemId: W.itemId, targetItemId: U.itemId, requestId: unique("ex") });
  expect(o2.status).toBe(201);
  expect(o3.status).toBe(201);
  const beforeW = (await pointsOf("U-R11")).balance;
  const [c2, c3] = await Promise.all([
    api.call("U-R12", "POST", "/api/exchanges/" + o2.body.offer.id + "/confirm", { requestId: unique("ex") }),
    api.call("U-R13", "POST", "/api/exchanges/" + o3.body.offer.id + "/confirm", { requestId: unique("ex") }),
  ]);
  expect([c2.status, c3.status].sort()).toEqual([201, 409]);
  const loser = c2.status === 409 ? c2 : c3;
  expect(loser.body.error.code).toBe("ITEM_NOT_LOCKABLE");
  const supView = await api.call("U-S01", "GET", "/api/exchanges");
  const dealsWithW = supView.body.offers.filter((o) => o.status === "DEAL" && (o.itemA === W.itemId || o.itemB === W.itemId));
  expect(dealsWithW.length).toBe(1);
  const dW = await api.call("U-R11", "GET", "/api/items/" + W.itemId);
  expect(dW.body.item.status).toBe("EXCHANGED");
  const earnW = (await pointsOf("U-R11")).entries.filter((e) => e.refId === W.itemId && e.kind === "EARN");
  expect(earnW.length).toBe(1);
  expect((await pointsOf("U-R11")).balance).toBe(beforeW + expectedDelta(meta.rule, "digital", "GOOD", 1));
  // 捐赠物品不可发起或参与置换
  const donate = await pushToPendingMatch(api, meta, "U-R12", { categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", title: "不可置换的捐赠旧物" });
  const ex2 = await pushToPendingMatch(api, meta, "U-R11", { categoryId: "toys", qty: 1, condition: "GOOD", intent: "EXCHANGE", title: "置换发起测试旧物" });
  const badOffer = await api.call("U-R12", "POST", "/api/exchanges", { itemId: donate.itemId, targetItemId: ex2.itemId, requestId: unique("ex") });
  assertError(badOffer, 409, "NOT_EXCHANGE_ITEM", "捐赠物品发起置换");
});

test("API-17 争议：无证据/重复/未签收/逾期拒绝，举证照片校验与未决暂停入账", async () => {
  const awarded = await pushToAwarded(api, meta, "U-R05", { categoryId: "home", qty: 2, condition: "GOOD", intent: "DONATE", title: "争议测试旧桌布" });
  const id = awarded.itemId;
  const noEvidence = await openDispute(api, "U-R05", id, "  ");
  expect(noEvidence.status).toBe(422);
  expect(noEvidence.body.error.code).toBe("EVIDENCE_REQUIRED");
  const stranger = await openDispute(api, "U-R06", id, "无关居民试图发起争议");
  expect(stranger.status).toBe(403);
  const pending = await pushToPendingMatch(api, meta, "U-R05", { categoryId: "toys", qty: 1, condition: "GOOD", title: "未签收争议测试旧物" });
  const tooEarly = await openDispute(api, "U-R05", pending.itemId, "尚未签收就发起争议");
  expect(tooEarly.status).toBe(409);
  const photos = [await makeJpeg(640, 480), await makeJpeg(480, 640)];
  const open = await openDispute(api, "U-R05", id, "签收后发现边角有明显开裂，与描述不符", photos);
  expect(open.status).toBe(201);
  expect(open.body.dispute.status).toBe("OPEN");
  expect(open.body.dispute.photos.length).toBe(2);
  const dup = await openDispute(api, "U-V02", id, "接收方再次发起争议试图重复");
  expect(dup.status).toBe(409);
  expect(dup.body.error.code).toBe("ALREADY_DISPUTED");
  const blocked = await api.call("U-G01", "POST", "/api/items/" + id + "/award", { requestId: unique("aw") });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error.code).toBe("DISPUTE_PENDING");
  const late = await openDispute(api, "U-R01", "I-H-001", "历史物品早已超过争议时限");
  expect(late.status).toBe(409);
  expect(late.body.error.code).toBe("DISPUTE_WINDOW_EXPIRED");
  // 举证照片伪装校验应整体拒绝且原状态不变
  const recv = await pushToReceived(api, meta, "U-R06", { categoryId: "books", qty: 1, condition: "GOOD", title: "争议照片校验旧书" });
  const fakeDisp = await openDispute(api, "U-R06", recv.itemId, "附伪装照片的争议", [Buffer.from("不是图片")]);
  expect(fakeDisp.status).toBe(422);
  expect(fakeDisp.body.error.code).toBe("PHOTO_TYPE");
  const stillReceived = await api.call("U-R06", "GET", "/api/items/" + recv.itemId);
  expect(stillReceived.body.item.status).toBe("RECEIVED");
  const okNoPhoto = await openDispute(api, "U-R06", recv.itemId, "有原因说明即可受理，照片为可选举证");
  expect(okNoPhoto.status).toBe(201);
});

test("API-18 主管回避、维持与撤回发放", async () => {
  const viaS01 = await pushToReceived(api, meta, "U-R06", { categoryId: "books", qty: 1, condition: "GOOD", title: "回避测试旧书" }, { matcher: "U-S01" });
  const award = await api.call("U-G01", "POST", "/api/items/" + viaS01.itemId + "/award", { requestId: unique("aw") });
  expect(award.status).toBe(201);
  const open1 = await openDispute(api, "U-V01", viaS01.itemId, "接收方复核发现封面与描述不符");
  expect(open1.status).toBe(201);
  const dispute1 = open1.body.dispute.id;
  const recuse = await api.call("U-S01", "POST", "/api/disputes/" + dispute1 + "/rule", { outcome: "UPHOLD", note: "本人曾匹配该件，试图自裁", requestId: unique("rl") });
  expect(recuse.status).toBe(403);
  expect(recuse.body.error.code).toBe("RECUSAL_REQUIRED");
  const balanceBefore = (await pointsOf("U-R06")).balance;
  const nonSup = await api.call("U-G01", "POST", "/api/disputes/" + dispute1 + "/rule", { outcome: "UPHOLD", note: "登记员无权裁定", requestId: unique("rl") });
  expect(nonSup.status).toBe(403);
  const uphold = await api.call("U-S02", "POST", "/api/disputes/" + dispute1 + "/rule", { outcome: "UPHOLD", note: "证据不足，维持原签收与积分", requestId: unique("rl") });
  expect(uphold.status).toBe(200);
  expect(uphold.body.dispute.status).toBe("CLOSED");
  expect(uphold.body.dispute.outcome).toBe("UPHOLD");
  expect(uphold.body.item.status).toBe("RECEIVED");
  expect((await pointsOf("U-R06")).balance).toBe(balanceBefore);
  const again = await api.call("U-S02", "POST", "/api/disputes/" + dispute1 + "/rule", { outcome: "REVOKE", note: "重复裁定", requestId: unique("rl") });
  expect(again.status).toBe(409);
  expect(again.body.error.code).toBe("DISPUTE_CLOSED");
  // 撤回发放：冲正一次，物品仍留接收方
  const awarded = await pushToAwarded(api, meta, "U-R06", { categoryId: "home", qty: 1, condition: "GOOD", title: "撤回发放测试旧物" });
  const balBeforeAward = awarded.beforeBalance;
  const open2 = await openDispute(api, "U-R06", awarded.itemId, "发现描述夸大，申请撤回积分发放");
  expect(open2.status).toBe(201);
  const revoke = await api.call("U-S02", "POST", "/api/disputes/" + open2.body.dispute.id + "/rule", { outcome: "REVOKE", note: "描述确有不实，撤回发放积分", requestId: unique("rl") });
  expect(revoke.status).toBe(200);
  expect(revoke.body.outcome).toBe("REVOKE");
  expect(revoke.body.item.status).toBe("RECEIVED");
  const p = await pointsOf("U-R06");
  expect(p.balance).toBe(balBeforeAward);
  const rev = p.entries.filter((e) => e.refId === awarded.itemId && e.kind === "REVERSAL");
  expect(rev.length).toBe(1);
  expect(rev[0].delta).toBe(-awarded.delta);
  const reaward = await api.call("U-G01", "POST", "/api/items/" + awarded.itemId + "/award", { requestId: unique("aw") });
  expect(reaward.status).toBe(409);
  expect((await pointsOf("U-R06")).balance).toBe(balBeforeAward);
});

test("API-19 退回居民：一次逆向交接、回到退回待验收、不再匹配、只冲正一次", async () => {
  const awarded = await pushToAwarded(api, meta, "U-R07", { categoryId: "home", qty: 2, condition: "GOOD", title: "退回测试旧桌布" });
  const open = await openDispute(api, "U-R07", awarded.itemId, "物品破损严重，申请退回居民");
  expect(open.status).toBe(201);
  const ruled = await api.call("U-S02", "POST", "/api/disputes/" + open.body.dispute.id + "/rule", { outcome: "RETURN", note: "证据充分，退回居民并冲正", requestId: unique("rl") });
  expect(ruled.status).toBe(200);
  expect(ruled.body.outcome).toBe("RETURN");
  expect(ruled.body.item.status).toBe("AWAITING_REINSPECTION");
  expect(ruled.body.item.returnCount).toBe(1);
  const detail = await api.call("U-R07", "GET", "/api/items/" + awarded.itemId);
  assert(!!detail.body.reverseHandover, "未生成逆向交接记录");
  expect(detail.body.reverseHandover.disputeId).toBe(open.body.dispute.id);
  expect(detail.body.reverseHandover.receiverId).toBe("V02");
  const rhCreatedAt = detail.body.reverseHandover.createdAt;
  const p = await pointsOf("U-R07");
  expect(p.balance).toBe(awarded.beforeBalance);
  const entriesForItem = p.entries.filter((e) => e.refId === awarded.itemId);
  expect(entriesForItem.filter((e) => e.kind === "EARN").length).toBe(1);
  expect(entriesForItem.filter((e) => e.kind === "REVERSAL").length).toBe(1);
  const ruleAgain = await api.call("U-S02", "POST", "/api/disputes/" + open.body.dispute.id + "/rule", { outcome: "RETURN", note: "重复裁定", requestId: unique("rl") });
  expect(ruleAgain.status).toBe(409);
  const awardAgain = await api.call("U-G01", "POST", "/api/items/" + awarded.itemId + "/award", { requestId: unique("aw") });
  expect(awardAgain.status).toBe(409);
  expect(awardAgain.body.error.code).toBe("ITEM_NOT_RECEIVED");
  const matchAgain = await api.call("U-G01", "POST", "/api/items/" + awarded.itemId + "/match", { receiverId: "V02", requestId: unique("mt") });
  expect(matchAgain.status).toBe(409);
  const d2 = await api.call("U-R07", "GET", "/api/items/" + awarded.itemId);
  expect(d2.body.reverseHandover.createdAt).toBe(rhCreatedAt);
  expect((await pointsOf("U-R07")).balance).toBe(awarded.beforeBalance);
  // 未入账即退回：无流水、无冲正，仍不可再自动匹配或发分
  const recvd = await pushToReceived(api, meta, "U-R07", { categoryId: "books", qty: 1, condition: "GOOD", title: "未入账退回测试旧书" });
  const balBefore = (await pointsOf("U-R07")).balance;
  const open2 = await openDispute(api, "U-R07", recvd.itemId, "尚未发分但已签收，申请退回");
  expect(open2.status).toBe(201);
  const r2 = await api.call("U-S02", "POST", "/api/disputes/" + open2.body.dispute.id + "/rule", { outcome: "RETURN", note: "未入账，退回且不再发放", requestId: unique("rl") });
  expect(r2.status).toBe(200);
  expect(r2.body.item.status).toBe("AWAITING_REINSPECTION");
  const p2 = await pointsOf("U-R07");
  expect(p2.balance).toBe(balBefore);
  expect(p2.entries.filter((e) => e.refId === recvd.itemId).length).toBe(0);
  const awardAfter = await api.call("U-G01", "POST", "/api/items/" + recvd.itemId + "/award", { requestId: unique("aw") });
  expect(awardAfter.status).toBe(409);
});

test("API-20 主管调整单：原因必填、另一主管复核、重复审批不重复入账", async () => {
  const before = (await pointsOf("U-R19")).balance;
  const create = await api.call("U-S01", "POST", "/api/points/adjustments", { userId: "U-R19", delta: 37, reason: "社区志愿服务时长折算奖励", requestId: unique("adj") });
  expect(create.status).toBe(201);
  expect(create.body.adjustment.status).toBe("PENDING");
  const adjId = create.body.adjustment.id;
  const self = await api.call("U-S01", "POST", "/api/points/adjustments/" + adjId + "/review", { approve: true, requestId: unique("adj") });
  expect(self.status).toBe(403);
  expect(self.body.error.code).toBe("SELF_REVIEW_FORBIDDEN");
  const residentReview = await api.call("U-R19", "POST", "/api/points/adjustments/" + adjId + "/review", { approve: true, requestId: unique("adj") });
  expect(residentReview.status).toBe(403);
  const regCreate = await api.call("U-G01", "POST", "/api/points/adjustments", { userId: "U-R19", delta: 10, reason: "登记员试图调整积分" });
  expect(regCreate.status).toBe(403);
  const zero = await api.call("U-S01", "POST", "/api/points/adjustments", { userId: "U-R19", delta: 0, reason: "零分调整应被拒绝" });
  expect(zero.status).toBe(422);
  const shortReason = await api.call("U-S01", "POST", "/api/points/adjustments", { userId: "U-R19", delta: 5, reason: "好" });
  expect(shortReason.status).toBe(422);
  const approve = await api.call("U-S02", "POST", "/api/points/adjustments/" + adjId + "/review", { approve: true, requestId: unique("adj") });
  expect(approve.status).toBe(200);
  expect(approve.body.adjustment.status).toBe("APPROVED");
  expect(approve.body.entry.kind).toBe("ADJUST");
  expect(approve.body.entry.delta).toBe(37);
  const after = await pointsOf("U-R19");
  expect(after.balance).toBe(before + 37);
  const approveAgain = await api.call("U-S02", "POST", "/api/points/adjustments/" + adjId + "/review", { approve: true, requestId: unique("adj") });
  assertError(approveAgain, 409, "ADJUSTMENT_CLOSED", "重复复核调整单");
  expect((await pointsOf("U-R19")).balance).toBe(before + 37);
  const neg = await api.call("U-S01", "POST", "/api/points/adjustments", { userId: "U-R19", delta: -5, reason: "误发积分扣减测试", requestId: unique("adj") });
  expect(neg.status).toBe(201);
  const reject = await api.call("U-S02", "POST", "/api/points/adjustments/" + neg.body.adjustment.id + "/review", { approve: false, requestId: unique("adj") });
  expect(reject.status).toBe(200);
  expect(reject.body.adjustment.status).toBe("REJECTED");
  expect((await pointsOf("U-R19")).balance).toBe(before + 37);
  const list = await api.call("U-S02", "GET", "/api/points/adjustments");
  expect(list.status).toBe(200);
  assert(list.body.adjustments.some((a) => a.id === adjId), "调整单列表缺少已通过记录");
  const residentList = await api.call("U-R19", "GET", "/api/points/adjustments");
  expect(residentList.status).toBe(403);
});

test("API-21 规则版本：主管发布新版本、新发分沿用新规则、旧流水保留旧版本", async () => {
  const invalid = await api.call("U-S01", "POST", "/api/rules", { conditionFactors: { NEW: -1 }, requestId: unique("rl") });
  assertError(invalid, 422, "RULE_INVALID", "非法成色系数");
  const residentPost = await api.call("U-R14", "POST", "/api/rules", { categoryBase: { books: 99 } });
  expect(residentPost.status).toBe(403);
  const ruleBase = (await getMeta(api)).rule;
  const expectedVersion = "v" + (Number(String(ruleBase.version).replace(/[^0-9]/g, "")) + 1);
  const pub = await api.call("U-S01", "POST", "/api/rules", { categoryBase: { books: 20 }, requestId: unique("rl") });
  expect(pub.status).toBe(201);
  expect(pub.body.rule.version).toBe(expectedVersion);
  expect(pub.body.rule.categoryBase.books).toBe(20);
  expect(pub.body.rule.categoryBase.home).toBe(meta.rule.categoryBase.home);
  const anon = await api.call("anon", "GET", "/api/rules");
  expect(anon.status).toBe(401);
  const r20 = await api.call("U-R14", "GET", "/api/rules");
  expect(r20.status).toBe(200);
  expect(r20.body.rule.version).toBe(expectedVersion);
  const meta2 = await getMeta(api);
  expect(meta2.rule.version).toBe(expectedVersion);
  const oldPts = await pointsOf("U-R01");
  assert(oldPts.entries.some((e) => e.ruleVersion === "v1"), "旧流水应保留 v1");
  const flow = await pushToAwarded(api, meta2, "U-R14", { categoryId: "books", qty: 2, condition: "GOOD", title: "新规则发分测试旧书" });
  expect(flow.award.entry.ruleVersion).toBe(expectedVersion);
  expect(flow.award.entry.delta).toBe(40);
});

test("API-22 角色管理：主管变更角色并即时生效，其他角色拒绝", async () => {
  const users = await api.call("U-S01", "GET", "/api/users");
  expect(users.status).toBe(200);
  assert(users.body.users.some((u) => u.id === "U-R21" && u.role === "resident"), "用户名录缺少 U-R21");
  const residentList = await api.call("U-R01", "GET", "/api/users");
  expect(residentList.status).toBe(403);
  const registrarChange = await api.call("U-G01", "POST", "/api/users/U-R21/role", { role: "picker", requestId: unique("ur") });
  expect(registrarChange.status).toBe(403);
  const badRole = await api.call("U-S01", "POST", "/api/users/U-R21/role", { role: "owner", requestId: unique("ur") });
  assertError(badRole, 422, "ROLE_INVALID", "非法角色");
  const unknownUser = await api.call("U-S01", "POST", "/api/users/U-NOPE/role", { role: "picker", requestId: unique("ur") });
  expect(unknownUser.status).toBe(404);
  await api.login("U-R21");
  const toPicker = await api.call("U-S01", "POST", "/api/users/U-R21/role", { role: "picker", requestId: unique("ur") });
  expect(toPicker.status).toBe(200);
  expect(toPicker.body.user.role).toBe("picker");
  const me = await api.call("U-R21", "GET", "/api/session");
  expect(me.body.user.role).toBe("picker");
  const asPickerTasks = await api.call("U-R21", "GET", "/api/tasks");
  expect(asPickerTasks.status).toBe(200);
  const back = await api.call("U-S01", "POST", "/api/users/U-R21/role", { role: "resident", requestId: unique("ur") });
  expect(back.status).toBe(200);
  expect(back.body.user.role).toBe("resident");
  const tasksAgain = await api.call("U-R21", "GET", "/api/tasks");
  expect(tasksAgain.status).toBe(403);
});

test("API-23 审计只追加：成功与被拒记录、拒绝改删、匿名拒绝", async () => {
  const before = await api.call("U-S01", "GET", "/api/audit?limit=500");
  expect(before.status).toBe(200);
  const totalBefore = before.body.total;
  expect(totalBefore).toBeGreaterThan(0);
  const latest = before.body.audit[0];
  const first = latest;
  const deniedRead = await api.call("U-R01", "GET", "/api/audit");
  expect(deniedRead.status).toBe(403);
  const afterDeny = await api.call("U-S01", "GET", "/api/audit?limit=20");
  const deniedRow = afterDeny.body.audit.find((a) => a.actorId === "U-R01" && a.action === "audit.read" && String(a.result).startsWith("DENIED"));
  assert(!!deniedRow, "越权读取审计的尝试未记入审计");
  const deniedWrite = await api.call("U-R01", "POST", "/api/rules", { categoryBase: { books: 1 } });
  expect(deniedWrite.status).toBe(403);
  const failedCreate = await api.call("U-R01", "POST", "/api/items", { title: "校验失败记录测试", categoryId: "home", qty: 0, condition: "GOOD", intent: "DONATE" });
  expect(failedCreate.status).toBe(422);
  const after = await api.call("U-S01", "GET", "/api/audit?limit=10");
  assert(after.body.audit.some((a) => a.actorId === "U-R01" && a.action === "rules.update" && String(a.result).startsWith("DENIED")), "被拒写操作未记录");
  assert(after.body.audit.some((a) => a.actorId === "U-R01" && a.action === "item.create" && a.result === "REJECTED"), "校验失败尝试未记录");
  for (const row of after.body.audit.slice(0, 5)) {
    assert(typeof row.createdAt === "string" && row.createdAt.length > 10, "审计缺少服务端时间");
    assert(typeof row.actorRole === "string", "审计缺少角色");
  }
  const patchAudit = await api.call("U-S01", "PATCH", "/api/audit/" + first.id, { action: "被篡改" });
  expect([403, 404, 405]).toContain(patchAudit.status);
  const deleteAudit = await api.call("U-S01", "DELETE", "/api/audit/" + first.id);
  expect([403, 404, 405]).toContain(deleteAudit.status);
  const postAudit = await api.call("U-S01", "POST", "/api/audit", { action: "伪造" });
  expect([403, 404, 405]).toContain(postAudit.status);
  const after2 = await api.call("U-S01", "GET", "/api/audit?limit=50");
  expect(after2.body.total).toBeGreaterThanOrEqual(totalBefore);
  const first2 = after2.body.audit.find((a) => a.id === latest.id);
  expect(first2).toEqual(latest);
  const anon = await api.call("anon", "GET", "/api/audit");
  expect(anon.status).toBe(401);
});

test("API-24 积分隔离与禁止转账提现", async () => {
  const b01 = (await pointsOf("U-R01")).balance;
  const transfer = await api.call("U-R01", "POST", "/api/points/transfer", { toUserId: "U-R02", amount: 5 });
  expect(transfer.status).toBe(404);
  const withdraw = await api.call("U-R01", "POST", "/api/points/withdraw", { amount: 5 });
  expect(withdraw.status).toBe(404);
  expect((await pointsOf("U-R01")).balance).toBe(b01);
  const p01 = await pointsOf("U-R01");
  const p02 = await pointsOf("U-R02");
  assert(p01.entries.every((e) => e.userId === "U-R01"), "R01 流水混入他人");
  assert(p02.entries.every((e) => e.userId === "U-R02"), "R02 流水混入他人");
  const detail = await api.call("U-R01", "GET", "/api/items/" + "I-H-001");
  expect(detail.status).toBe(200);
  const forbidden = await api.call("U-R01", "GET", "/api/points?userId=U-R02");
  assert(forbidden.body.entries.every((e) => e.userId === "U-R01"), "积分查询参数越权读到他人流水");
});