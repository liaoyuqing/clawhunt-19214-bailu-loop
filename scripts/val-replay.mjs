// npm run val:replay：把初始工程复制到全新临时目录，以固定种子、空闲回环端口启动两遍，确认旧功能可用、新功能尚缺且初态一致。
import path from "node:path";
import fs from "node:fs";
import { ROOT, TMP, REPORTS, copyProject, junction, runNpm, runVitest, writeLog, writeJson, parseArgs, freePort, startServer, nowStamp, cleanupDir, sha256 } from "./lib/kit.mjs";

const args = parseArgs(process.argv.slice(2));
const runs = Number(args.runs || 2);
const outPath = args.out ? path.resolve(ROOT, String(args.out)) : path.join(REPORTS, "replay.json");
const stamp = nowStamp();

function client(base) {
  const jars = {};
  async function call(method, p, body, who) {
    const headers = {};
    if (who && jars[who]) headers.cookie = jars[who];
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const setc = res.headers.get("set-cookie");
    if (setc && who) jars[who] = setc.split(";")[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) {}
    return { status: res.status, body: json };
  }
  return { call, jars };
}

async function collectState(base) {
  const api = client(base);
  const meta = await api.call("GET", "/api/meta");
  const loginR = await api.call("POST", "/api/session", { userId: "U-R01" }, "R01");
  const loginS = await api.call("POST", "/api/session", { userId: "U-S01" }, "S01");
  const items = await api.call("GET", "/api/items", undefined, "R01");
  const points = await api.call("GET", "/api/points", undefined, "R01");
  const receivers = await api.call("GET", "/api/receivers", undefined, "R01");
  const rules = await api.call("GET", "/api/rules", undefined, "R01");
  const audit = await api.call("GET", "/api/audit?limit=500", undefined, "S01");
  const stable = {
    meta: {
      sites: meta.body.sites, categories: meta.body.categories, buildings: meta.body.buildings,
      receivers: meta.body.receivers, pickers: meta.body.pickers, rule: meta.body.rule,
      statuses: meta.body.statuses, forbiddenTerms: meta.body.forbiddenTerms, disputeWindowHours: meta.body.disputeWindowHours,
    },
    items: items.body.items, points: points.body, receivers: receivers.body.receivers, rules: rules.body.rule,
    audit: (audit.body.audit || []).filter((a) => a.action !== "session.login"), auditTotal: audit.body.total,
  };
  const digest = sha256(JSON.stringify(stable));
  const counts = { items: items.body.items.length, pointsEntries: points.body.entries.length, audit: audit.body.total, receivers: receivers.body.receivers.length };
  // 旧功能可用性
  const oldChecks = {
    metaOk: meta.status === 200 && meta.body.ok === true && meta.body.sites.length === 3 && meta.body.categories.length === 6,
    loginOk: loginR.status === 200 && loginR.body.user && loginR.body.user.id === "U-R01",
    itemsOk: items.status === 200 && items.body.items.length > 0 && items.body.items.every((it) => it.residentId === "U-R01"),
    pointsOk: points.status === 200 && typeof points.body.balance === "number" && points.body.entries.every((e) => e.userId === "U-R01"),
    receiversOk: receivers.status === 200 && receivers.body.receivers.length === 3,
    auditOk: audit.status === 200 && Array.isArray(audit.body.audit) && audit.body.audit.length > 0,
  };
  const oldDenied = await api.call("GET", "/api/audit", undefined, "R01");
  oldChecks.auditDenied = oldDenied.status === 403;
  // 新功能尚缺：受理、预约、规则发布应 404
  const created = await api.call("POST", "/api/items", { title: "复现探针旧台灯", categoryId: "home", qty: 1, condition: "GOOD", intent: "DONATE", description: "复现检查用合成物品" }, "R01");
  const newChecks = {
    acceptMissing: created.status === 201 ? (await api.call("POST", "/api/items/" + created.body.item.id + "/accept", { requestId: "replay-accept" }, "S01")).status === 404 : false,
    appointmentsMissing: (await api.call("GET", "/api/appointments", undefined, "R01")).status === 404,
    rulesWriteMissing: (await api.call("POST", "/api/rules", { categoryBase: { books: 10 } }, "S01")).status === 404,
  };
  return { digest, counts, oldChecks, newChecks, oldOk: Object.values(oldChecks).every(Boolean), newMissing: Object.values(newChecks).every(Boolean) };
}

const results = [];
let ok = true;
for (let run = 1; run <= runs; run++) {
  const tmpBase = path.join(TMP, "replay-" + run + "-" + stamp);
  const proj = path.join(tmpBase, "app");
  const dataDir = path.join(tmpBase, "state");
  const rec = { run, installExit: null, buildExit: null, baselineExit: null, digest: null, counts: null, oldChecks: null, newChecks: null, oldOk: false, newMissing: false, notes: [] };
  try {
    copyProject(path.join(ROOT, "workspace"), proj);
    if (args["reuse-deps"] === true) {
      junction(path.join(ROOT, "workspace", "node_modules"), path.join(proj, "node_modules"));
      rec.installExit = 0;
    } else {
      const inst = runNpm(["ci", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: proj, timeoutMs: 900000 });
      rec.installExit = inst.status;
      writeLog("replay-" + run + "-install.log", inst.out);
    }
    if (rec.installExit !== 0) { rec.notes.push("依赖安装失败"); ok = false; results.push(rec); continue; }
    const build = runNpm(["run", "build"], { cwd: proj, timeoutMs: 600000 });
    rec.buildExit = build.status;
    writeLog("replay-" + run + "-build.log", build.out);
    if (build.status !== 0) { rec.notes.push("生产构建失败"); ok = false; results.push(rec); continue; }
    const baseline = runNpm(["test"], { cwd: proj, timeoutMs: 300000 });
    rec.baselineExit = baseline.status;
    writeLog("replay-" + run + "-baseline.log", baseline.out);
    const port = await freePort();
    const server = await startServer(proj, dataDir, port);
    let state;
    try { state = await collectState(server.base); }
    finally { const sl = await server.stop(); writeLog("replay-" + run + "-server.log", sl.out + "\n" + sl.err); }
    Object.assign(rec, state);
    if (rec.baselineExit !== 0 || !rec.oldOk || !rec.newMissing) { rec.notes.push("旧功能或新功能缺口复核未达预期"); ok = false; }
  } catch (e) {
    rec.notes.push("异常：" + String(e && e.stack || e).slice(0, 1200));
    ok = false;
  } finally {
    if (args.keep !== true) cleanupDir(tmpBase);
  }
  results.push(rec);
}
const digestsEqual = results.length >= 2 && results.every((r) => r.digest && r.digest === results[0].digest);
if (!digestsEqual) ok = false;
const report = { generatedAt: new Date().toISOString(), command: "npm run val:replay" + (args["reuse-deps"] ? " -- --reuse-deps" : ""), node: process.version, runs: results, digestsEqual, digest: results[0] ? results[0].digest : null, ok };
writeJson(outPath, report);
for (const r of results) console.log("run " + r.run + ": install=" + r.installExit + " build=" + r.buildExit + " baseline=" + r.baselineExit + " oldOk=" + r.oldOk + " newMissing=" + r.newMissing + " digest=" + String(r.digest).slice(0, 16) + " counts=" + JSON.stringify(r.counts));
for (const r of results) for (const n of r.notes) console.log("  note[run " + r.run + "]: " + n.slice(0, 300));
console.log("digestsEqual=" + digestsEqual + "  replay report: " + path.relative(ROOT, outPath) + (ok ? "  OK" : "  NOT_OK"));
process.exit(ok ? 0 : 1);