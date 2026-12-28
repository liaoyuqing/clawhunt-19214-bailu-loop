// 01 旧功能回归（初始工程与参考解都应通过）
import { beforeAll, test, expect } from "vitest";
import { createClient, getMeta, assert } from "./helpers.mjs";

const api = createClient();
let meta;

beforeAll(async () => {
  meta = await getMeta(api);
  for (const id of ["U-R01", "U-R02", "U-S01"]) await api.login(id);
});

test("REG-01 元数据、合成登录与匿名拒绝", async () => {
  expect(meta.sites.length).toBe(3);
  expect(meta.categories.length).toBe(6);
  expect(meta.receivers.length).toBe(3);
  expect(meta.rule.version).toMatch(/^v\d+$/);
  expect(Object.keys(meta.rule.categoryBase).length).toBe(6);
  expect(meta.rule.conditionFactors.GOOD).toBe(100);
  expect(meta.slots.length).toBeGreaterThanOrEqual(3);
  expect(meta.slots[0].slots.length).toBe(24);
  expect(meta.slots[0].slots[0].start).toMatch(/T08:00:00\+08:00$/);
  expect(meta.slots[0].slots[23].end).toMatch(/T20:00:00\+08:00$/);
  const anon = await api.call("anon", "GET", "/api/items");
  expect(anon.status).toBe(401);
  const bad = await api.call("anon", "GET", "/api/session", undefined, { headers: { cookie: "bailu_uid=U-R01.9999999999.deadbeef" } });
  expect(bad.status).toBe(200);
  expect(bad.body.user).toBeNull();
});

test("REG-02 物品列表筛选、本人范围与新建登记", async () => {
  const list = await api.call("U-R01", "GET", "/api/items");
  expect(list.status).toBe(200);
  expect(list.body.items.length).toBeGreaterThan(0);
  assert(list.body.items.every((it) => it.residentId === "U-R01"), "居民列表混入他人登记");
  const books = await api.call("U-R01", "GET", "/api/items?category=books");
  assert(books.body.items.every((it) => it.categoryId === "books"), "类别筛选未生效");
  const created = await api.call("U-R01", "POST", "/api/items", { title: "旧台灯", categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", description: "功能正常，灯罩有轻微磨损" });
  expect(created.status).toBe(201);
  expect(created.body.item.status).toBe("SUBMITTED");
  const mine = await api.call("U-R01", "GET", "/api/items");
  assert(mine.body.items.some((it) => it.id === created.body.item.id), "新登记未出现在本人列表");
  const other = await api.call("U-R02", "GET", "/api/items");
  assert(!other.body.items.some((it) => it.id === created.body.item.id), "他人不应看到该登记");
});

test("REG-03 积分只读与接收方名录", async () => {
  const pts = await api.call("U-R01", "GET", "/api/points");
  expect(pts.status).toBe(200);
  expect(typeof pts.body.balance).toBe("number");
  expect(pts.body.balance).toBeGreaterThan(0);
  assert(pts.body.entries.every((e) => e.userId === "U-R01"), "积分流水混入他人");
  expect(pts.body.rule.version).toBe(meta.rule.version);
  const rec = await api.call("U-R01", "GET", "/api/receivers");
  expect(rec.status).toBe(200);
  expect(rec.body.receivers.length).toBe(3);
  for (const r of rec.body.receivers) {
    expect(typeof r.remaining).toBe("number");
    expect(r.remaining).toBe(Math.max(0, r.quota - r.used));
    expect(r.categories.length).toBeGreaterThan(0);
  }
  const anon = await api.call("anon", "GET", "/api/receivers");
  expect(anon.status).toBe(401);
});

test("REG-04 基础审计只读权限", async () => {
  const deny = await api.call("U-R01", "GET", "/api/audit");
  expect(deny.status).toBe(403);
  const ok = await api.call("U-S01", "GET", "/api/audit?limit=50");
  expect(ok.status).toBe(200);
  expect(Array.isArray(ok.body.audit)).toBe(true);
  expect(ok.body.audit.length).toBeGreaterThan(0);
  for (const row of ok.body.audit.slice(0, 5)) {
    expect(typeof row.action).toBe("string");
    expect(typeof row.result).toBe("string");
    expect(typeof row.createdAt).toBe("string");
  }
});