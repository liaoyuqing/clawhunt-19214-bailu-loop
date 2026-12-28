// UI 层黑盒验收（Playwright 驱动 Chromium）：旧页回归、移动端上传、键盘、错误反馈、分工可见性
import { afterAll, beforeAll, test, expect } from "vitest";
import { chromium } from "playwright";
import { BASE, createClient, getMeta, unique, slotAt, makeJpeg, makePng } from "./helpers.mjs";

const api = createClient();
let meta;
let browser;

beforeAll(async () => {
  meta = await getMeta(api);
  for (const id of ["U-R01", "U-R03", "U-R04", "U-R05", "U-R06", "U-R07", "U-G01", "U-D01", "U-P01", "U-P02", "U-S01"]) await api.login(id);
  browser = await chromium.launch({ headless: true });
});

afterAll(async () => {
  if (browser) await browser.close();
});

async function contextAs(who, viewport) {
  if (!api.jar[who]) await api.login(who);
  const raw = api.jar[who].split(";")[0];
  const idx = raw.indexOf("=");
  const name = raw.slice(0, idx), value = raw.slice(idx + 1);
  const context = await browser.newContext({ viewport: viewport || { width: 1280, height: 800 } });
  await context.addCookies([{ name, value, url: BASE }]);
  return context;
}

test("UI-01 旧功能页面回归：登录、类别筛选、积分只读与接收方名录（桌面）", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/login");
  await page.locator('[data-testid="login-U-R01"]').click();
  await page.waitForURL((u) => new URL(u).pathname === "/", { timeout: 20000 });
  await page.goto(BASE + "/items");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-list"] [data-item-id]').length > 0, null, { timeout: 20000 });
  await page.selectOption('[data-testid="category-filter"]', "books");
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('[data-testid="item-list"] [data-item-id]'));
    return cards.length > 0 && cards.every((c) => c.getAttribute("data-category") === "books");
  }, null, { timeout: 15000 });
  const cardCount = await page.locator('[data-testid="item-list"] [data-item-id]').count();
  expect(cardCount).toBeGreaterThan(0);
  await page.goto(BASE + "/points");
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="points-balance"]');
    const v = document.querySelector('[data-testid="rule-version"]');
    return !!b && /^\d+$/.test((b.textContent || "").trim()) && !!v && /^v\d+$/.test((v.textContent || "").trim());
  }, null, { timeout: 15000 });
  const buttons = await page.locator("button").allTextContents();
  expect(buttons.some((t) => /转账|提现/.test(t))).toBe(false);
  await page.goto(BASE + "/receivers");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="receiver-list"] [data-testid^="receiver-"]').length === 3, null, { timeout: 15000 });
  expect(errors).toEqual([]);
  await context.close();
});

test("UI-02 移动端登记与照片上传：主图/缩略图可见、伪装图片报错、无横向溢出", async () => {
  const context = await contextAs("U-R03", { width: 390, height: 844 });
  const page = await context.newPage();
  const title = "移动上传测试旧台灯" + unique("");
  await page.goto(BASE + "/items");
  await page.locator('[data-testid="item-title-input"]').fill(title);
  await page.locator('[data-testid="item-category-select"]').selectOption("home");
  await page.locator('[data-testid="item-qty-input"]').fill("1");
  await page.locator('[data-testid="item-submit"]').click();
  await page.locator('[data-testid="item-list"] [data-item-id]', { hasText: title }).first().waitFor({ timeout: 15000 });
  const card = page.locator('[data-testid="item-list"] [data-item-id]', { hasText: title }).first();
  const itemId = await card.getAttribute("data-item-id");
  await page.goto(BASE + "/items/" + itemId);
  await page.locator('[data-testid="photo-input"]').waitFor({ timeout: 15000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const jpg = await makeJpeg(800, 600, { orientation: 6 });
  const png = await makePng(360, 260);
  await page.locator('[data-testid="photo-input"]').setInputFiles([
    { name: "a.jpg", mimeType: "image/jpeg", buffer: jpg },
    { name: "b.png", mimeType: "image/png", buffer: png },
  ]);
  await page.locator('[data-testid="photo-submit"]').click();
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll('[data-testid="photo-thumb"]'));
    return imgs.length === 2 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  }, null, { timeout: 20000 });
  const natural = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="photo-thumb"]')).map((img) => img.naturalWidth));
  expect(natural.every((w) => w > 0)).toBe(true);
  await page.locator('[data-testid="photo-input"]').setInputFiles([{ name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("伪装成 jpg 的文本") }]);
  await page.locator('[data-testid="photo-submit"]').click();
  await page.locator('[data-testid="error-box"]').waitFor({ timeout: 15000 });
  const alertText = await page.locator('[data-testid="error-box"]').textContent();
  expect((alertText || "").trim().length).toBeGreaterThan(0);
  const thumbsAfter = await page.locator('[data-testid="photo-thumb"]').count();
  expect(thumbsAfter).toBe(2);
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow2).toBeLessThanOrEqual(1);
  await context.close();
});

test("UI-03 键盘提交与禁收校验错误反馈", async () => {
  const context = await contextAs("U-R04");
  const page = await context.newPage();
  await page.goto(BASE + "/items");
  await page.locator('[data-testid="item-title-input"]').focus();
  await page.keyboard.type("过期食品礼盒");
  await page.keyboard.press("Enter");
  await page.locator('[data-testid="error-box"]').waitFor({ timeout: 15000 });
  const text = await page.locator('[data-testid="error-box"]').textContent();
  expect((text || "").trim().length).toBeGreaterThan(0);
  expect(await page.locator('[data-testid="item-list"] [data-item-id]', { hasText: "过期食品礼盒" }).count()).toBe(0);
  const title = "键盘提交的旧台灯" + unique("");
  await page.locator('[data-testid="item-title-input"]').fill(title);
  await page.locator('[data-testid="item-title-input"]').focus();
  await page.keyboard.press("Enter");
  await page.locator('[data-testid="item-list"] [data-item-id]', { hasText: title }).first().waitFor({ timeout: 15000 });
  const notice = await page.locator('[role="status"]').first().textContent();
  expect(notice).toContain("登记成功");
  await context.close();
});

test("UI-04 登记员受理、不可变快照与追加修订单", async () => {
  const created = await api.call("U-R05", "POST", "/api/items", { title: "界面受理测试旧桌布", categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", description: "界面流程测试", requestId: unique("it") });
  expect(created.status).toBe(201);
  const itemId = created.body.item.id;
  const context = await contextAs("U-G01");
  const page = await context.newPage();
  await page.goto(BASE + "/items/" + itemId);
  await page.locator('[data-testid="accept-item"]').waitFor({ timeout: 15000 });
  await page.locator('[data-testid="accept-item"]').click();
  await page.waitForFunction(() => (document.querySelector('[data-testid="item-detail-status"]')?.textContent || "").includes("已受理"), null, { timeout: 15000 });
  await page.locator('[data-testid="item-snapshot"]').waitFor({ timeout: 15000 });
  const snapshotBefore = await page.locator('[data-testid="item-snapshot"]').textContent();
  expect(snapshotBefore).toContain("成色良好");
  await page.locator('[data-testid="amendment-note-input"]').fill("成色复判为有使用痕迹");
  await page.locator('[data-testid="amendment-condition-select"]').selectOption("FAIR");
  await page.locator('[data-testid="amendment-submit"]').click();
  await page.waitForFunction(() => (document.querySelector('[data-testid="amendment-list"]')?.textContent || "").includes("成色复判为有使用痕迹"), null, { timeout: 15000 });
  const snapshotAfter = await page.locator('[data-testid="item-snapshot"]').textContent();
  expect(snapshotAfter).toContain("成色良好");
  const listText = await page.locator('[data-testid="amendment-list"]').textContent();
  expect(listText).toContain("成色复判为有使用痕迹");
  await context.close();
});

test("UI-05 调度派单、取件员任务隔离与积分页角色差异", async () => {
  const created = await api.call("U-R06", "POST", "/api/items", { title: "界面派单测试旧玩具", categoryId: "toys", qty: 1, condition: "GOOD", intent: "DONATE", requestId: unique("it") });
  expect(created.status).toBe(201);
  const itemId = created.body.item.id;
  const acc = await api.call("U-G01", "POST", "/api/items/" + itemId + "/accept", { requestId: unique("ac") });
  expect(acc.status).toBe(200);
  const slot = slotAt(meta, 2, 23);
  const book = await api.call("U-R06", "POST", "/api/items/" + itemId + "/appointments", { slotStart: slot.start, slotEnd: slot.end, buildingId: "S1-E1", requestId: unique("bk") });
  expect(book.status).toBe(201);
  const apptId = book.body.appointment.id;
  await api.call("U-G01", "POST", "/api/appointments/" + apptId + "/confirm", { requestId: unique("cf") });
  const dctx = await contextAs("U-D01");
  const dp = await dctx.newPage();
  await dp.goto(BASE + "/appointments");
  await dp.locator('[data-testid="appt-' + apptId + '"]').waitFor({ timeout: 15000 });
  await dp.locator('[data-testid="picker-select-' + apptId + '"]').selectOption("U-P01");
  await dp.locator('[data-testid="dispatch-appt-' + apptId + '"]').click();
  await dp.waitForFunction((id) => (document.querySelector('[data-testid="appt-status-' + id + '"]')?.textContent || "").includes("已派单"), apptId, { timeout: 15000 });
  const dTasks = await api.call("U-D01", "GET", "/api/tasks");
  const task = dTasks.body.tasks.find((t) => t.appointmentId === apptId);
  expect(task).toBeTruthy();
  await dctx.close();
  // 为 P02 另建一个独立任务，确保页面有可见的本人任务行可等待（不依赖浏览器是否请求 /api/tasks）
  const created2 = await api.call("U-R07", "POST", "/api/items", { title: "界面任务隔离测试旧玩具", categoryId: "toys", qty: 1, condition: "GOOD", intent: "DONATE", requestId: unique("it") });
  expect(created2.status).toBe(201);
  const item2 = created2.body.item.id;
  expect((await api.call("U-G01", "POST", "/api/items/" + item2 + "/accept", { requestId: unique("ac") })).status).toBe(200);
  const slot2 = slotAt(meta, 2, 21);
  const book2 = await api.call("U-R07", "POST", "/api/items/" + item2 + "/appointments", { slotStart: slot2.start, slotEnd: slot2.end, buildingId: "S1-E1", requestId: unique("bk") });
  expect(book2.status).toBe(201);
  const appt2 = book2.body.appointment.id;
  expect((await api.call("U-G01", "POST", "/api/appointments/" + appt2 + "/confirm", { requestId: unique("cf") })).status).toBe(200);
  const disp2 = await api.call("U-D01", "POST", "/api/appointments/" + appt2 + "/dispatch", { pickerId: "U-P02", requestId: unique("ds") });
  expect(disp2.status).toBe(201);
  const task2Id = disp2.body.task.id;
  const p2ctx = await contextAs("U-P02");
  const p2page = await p2ctx.newPage();
  await p2page.goto(BASE + "/tasks");
  await p2page.locator('[data-testid="task-' + task2Id + '"]').waitFor({ timeout: 20000 });
  expect(await p2page.locator('[data-testid="task-' + task.id + '"]').count()).toBe(0);
  await p2ctx.close();
  const p1ctx = await contextAs("U-P01");
  const p1page = await p1ctx.newPage();
  await p1page.goto(BASE + "/tasks");
  await p1page.locator('[data-testid="task-' + task.id + '"]').waitFor({ timeout: 15000 });
  const statusText = await p1page.locator('[data-testid="task-status-' + task.id + '"]').textContent();
  expect(statusText).toContain("待出发");
  await p1ctx.close();
  const rctx = await contextAs("U-R06");
  const rpage = await rctx.newPage();
  await rpage.goto(BASE + "/points");
  await rpage.waitForFunction(() => /^\d+$/.test((document.querySelector('[data-testid="points-balance"]')?.textContent || "").trim()), null, { timeout: 15000 });
  expect(await rpage.locator('[data-testid="adjustment-form"]').count()).toBe(0);
  const rButtons = await rpage.locator("button").allTextContents();
  expect(rButtons.some((t) => /转账|提现/.test(t))).toBe(false);
  await rctx.close();
  const sctx = await contextAs("U-S01");
  const spage = await sctx.newPage();
  await spage.goto(BASE + "/points");
  await spage.locator('[data-testid="adjustment-form"]').waitFor({ timeout: 15000 });
  await sctx.close();
});