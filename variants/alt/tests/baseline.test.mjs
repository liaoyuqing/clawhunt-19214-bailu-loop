// 旧功能基线自检：启动生产构建后的服务，经 HTTP 验证登录、筛选、登记、积分只读、接收方名录与基础审计。
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";

const ROOT = process.cwd();
const HOST = process.env.BAILU_TEST_HOST || ["127", "0", "0", "1"].join(".");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bailu-baseline-"));
const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.error("缺少生产构建，请先运行 npm run build");
  process.exit(2);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, HOST, () => { const port = srv.address().port; srv.close(() => resolve(port)); });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const port = await freePort();
const base = "http://" + HOST + ":" + port;
const child = spawn(process.execPath, [nextBin, "start", "-p", String(port), "-H", HOST], {
  cwd: ROOT, env: Object.assign({}, process.env, { BAILU_DATA_DIR: dataDir, NODE_ENV: "production" }), stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (d) => { serverLog += d.toString(); });
child.stderr.on("data", (d) => { serverLog += d.toString(); });

async function waitReady() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try { const r = await fetch(base + "/api/meta"); if (r.ok) return; } catch (e) {}
    await sleep(300);
  }
  throw new Error("服务未在 60 秒内就绪：" + serverLog.slice(-800));
}

let cookie = "";
async function call(method, p, body, extraHeaders) {
  const headers = Object.assign({}, extraHeaders || {});
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers["cookie"] = cookie;
  const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const setc = res.headers.get("set-cookie");
  if (setc) cookie = setc.split(";")[0];
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { status: res.status, json, text };
}

let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log("PASS " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

try {
  await waitReady();
  let meta;
  await check("旧功能-01 公开元数据", async () => {
    const r = await call("GET", "/api/meta");
    assert(r.status === 200 && r.json.ok, "meta 状态异常");
    meta = r.json;
    assert(meta.sites.length === 3, "站点数量");
    assert(meta.categories.length === 6, "类别数量");
    assert(meta.rule && typeof meta.rule.version === "string", "规则版本");
    assert(Array.isArray(meta.slots) && meta.slots.length >= 3, "时段列表");
  });
  await check("旧功能-02 合成身份登录与回读", async () => {
    const r = await call("POST", "/api/session", { userId: "U-R01" });
    assert(r.status === 200 && r.json.user && r.json.user.id === "U-R01", "登录失败");
    const me = await call("GET", "/api/session");
    assert(me.json.user && me.json.user.role === "resident", "会话回读失败");
  });
  await check("旧功能-03 本人登记与类别筛选", async () => {
    const r = await call("GET", "/api/items");
    assert(r.status === 200, "列表状态 " + r.status);
    assert(r.json.items.length > 0, "应看到本人历史登记");
    assert(r.json.items.every((it) => it.residentId === "U-R01"), "混入了他人登记");
    const b = await call("GET", "/api/items?category=books");
    assert(b.json.items.every((it) => it.categoryId === "books"), "类别筛选未生效");
  });
  await check("旧功能-04 登记新物品", async () => {
    const r = await call("POST", "/api/items", { title: "旧台灯", categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", description: "功能正常，灯罩有轻微磨损" });
    assert(r.status === 201 && r.json.ok, "登记失败 " + r.status);
    assert(r.json.item.status === "SUBMITTED", "新登记状态");
    const list = await call("GET", "/api/items");
    assert(list.json.items.some((it) => it.id === r.json.item.id), "新登记未出现在列表");
  });
  await check("旧功能-05 积分只读页数据", async () => {
    const r = await call("GET", "/api/points");
    assert(r.status === 200 && typeof r.json.balance === "number", "积分余额");
    assert(r.json.entries.every((e) => e.userId === "U-R01"), "积分流水混入他人");
    assert(r.json.rule && r.json.rule.version, "规则版本缺失");
  });
  await check("旧功能-06 接收方名录", async () => {
    const r = await call("GET", "/api/receivers");
    assert(r.status === 200 && r.json.receivers.length === 3, "接收方数量");
    assert(r.json.receivers.every((x) => typeof x.remaining === "number"), "余量缺失");
  });
  await check("旧功能-07 基础审计权限", async () => {
    const deny = await call("GET", "/api/audit");
    assert(deny.status === 403, "居民不应能看审计");
    await call("POST", "/api/session", { userId: "U-S01" });
    const ok = await call("GET", "/api/audit?limit=50");
    assert(ok.status === 200 && ok.json.ok && Array.isArray(ok.json.audit), "主管读取审计失败");
    assert(ok.json.audit.length > 0, "初始审计为空");
  });
} catch (e) {
  failed++; console.log("FAIL setup :: " + e.message);
} finally {
  try { child.kill(); } catch (e) {}
  await sleep(500);
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
}
console.log("baseline: " + passed + " passed, " + failed + " failed");
process.exit(failed === 0 ? 0 : 1);
