// npm run val:faults：逐个物化缺陷副本（参考解 + 覆写补丁）构建并运行黑盒 API 用例，要求每个缺陷副本失败且命中预期用例；
// 同时物化等价正确实现 alt，要求完整 verifier（API + UI）全部通过。写 reports/faults.json。
import fs from "node:fs";
import path from "node:path";
import { ROOT, TMP, REPORTS, copyProject, copyOverlay, junction, ensureNpmDeps, runNpm, runVitest, writeLog, writeJson, parseArgs, freePort, startServer, nowStamp, cleanupDir, summarizeTests } from "./lib/kit.mjs";

const args = parseArgs(process.argv.slice(2));
const outPath = args.out ? path.resolve(ROOT, String(args.out)) : path.join(REPORTS, "faults.json");
const stamp = nowStamp();
const API_FILTERS = ["grader/02-core.test.mjs", "grader/03-advanced.test.mjs"];

// 确保用于物化的依赖存在
const dep = await ensureNpmDeps(path.join(ROOT, "solution"), "solution");
if (dep.status !== 0) { console.error("参考解依赖安装失败，无法物化对照副本"); process.exit(1); }
const SOL_NM = path.join(ROOT, "solution", "node_modules");

async function materialize(srcDir, overlayDir, name, filters, expect) {
  const tmpBase = path.join(TMP, "variant-" + name + "-" + stamp);
  const proj = path.join(tmpBase, "app");
  const dataDir = path.join(tmpBase, "runtime-data");
  const reportFile = path.join(tmpBase, "vitest.json");
  const rec = { name, title: expect.title || name, buildExit: null, vitestExit: null, total: 0, passed: 0, failed: 0, failedTests: [], expectFailAny: expect.expectFailAny || [], matchedExpectation: false, ok: false, notes: [] };
  try {
    copyProject(srcDir, proj);
    if (overlayDir) copyOverlay(overlayDir, proj);
    junction(SOL_NM, path.join(proj, "node_modules"));
    const build = runNpm(["run", "build"], { cwd: proj, timeoutMs: 600000 });
    rec.buildExit = build.status;
    writeLog("variant-" + name + "-build.log", build.out);
    if (build.status !== 0) { rec.notes.push("缺陷副本构建失败：" + build.out.slice(-500)); return rec; }
    const port = await freePort();
    const server = await startServer(proj, dataDir, port);
    let vt;
    try { vt = runVitest(server.base, reportFile, filters); }
    finally { const sl = await server.stop(); writeLog("variant-" + name + "-server.log", sl.out + "\n" + sl.err); }
    rec.vitestExit = vt.status; rec.total = vt.total; rec.passed = vt.passed; rec.failed = vt.failed;
    rec.failedTests = vt.tests.filter((t) => t.status !== "passed").map((t) => t.name);
    rec.tests = summarizeTests(vt.tests);
    writeLog("variant-" + name + "-vitest.log", vt.out);
    if (expect.kind === "fault") {
      rec.matchedExpectation = rec.failedTests.some((n) => rec.expectFailAny.some((p) => n.startsWith(p)));
      rec.ok = rec.vitestExit !== 0 && rec.failed > 0 && rec.matchedExpectation;
    } else {
      rec.ok = rec.vitestExit === 0 && rec.failed === 0 && rec.total > 0;
    }
    return rec;
  } catch (e) {
    rec.notes.push("异常：" + String(e && e.stack || e).slice(0, 1200));
    return rec;
  } finally {
    if (args.keep !== true) cleanupDir(tmpBase);
  }
}

const faultsRoot = path.join(ROOT, "variants", "faults");
let faultIds = fs.readdirSync(faultsRoot).filter((d) => fs.existsSync(path.join(faultsRoot, d, "manifest.json"))).sort();
if (args.only) { const only = String(args.only).split(",").map((x) => x.trim()).filter(Boolean); faultIds = faultIds.filter((id) => only.some((o) => id === o || id.startsWith(o))); }
const faults = [];
const concurrency = Math.max(1, Number(args.concurrency || 2));
const ordered = new Array(faultIds.length);
let cursor = 0;
async function faultWorker() {
  while (true) {
    const idx = cursor++;
    if (idx >= faultIds.length) break;
    const id = faultIds[idx];
    const dir = path.join(faultsRoot, id);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    const overlay = fs.existsSync(path.join(dir, "overlay")) ? path.join(dir, "overlay") : null;
    const rec = await materialize(path.join(ROOT, "solution"), overlay, id, API_FILTERS, { kind: "fault", title: manifest.title, expectFailAny: manifest.expectFailAny });
    rec.description = manifest.description || "";
    ordered[idx] = rec;
    console.log("[fault " + id + "] build=" + rec.buildExit + " vitestExit=" + rec.vitestExit + " failed=" + rec.failed + "/" + rec.total + " matched=" + rec.matchedExpectation + " ok=" + rec.ok + (rec.failedTests.length ? " :: " + rec.failedTests.map((n) => n.slice(0, 12)).join(",") : ""));
  }
}
await Promise.all(Array.from({ length: Math.min(concurrency, faultIds.length) }, () => faultWorker()));
for (const rec of ordered) faults.push(rec);

let alt = null;
if (args["no-alt"] !== true && (!args.only || String(args.only).startsWith("alt") || args.withAlt === true)) {
  alt = await materialize(path.join(ROOT, "variants", "alt"), null, "alt", [], { kind: "alt", title: "等价正确实现 alt（幂等请求表 + 流水事件投影余额）" });
  console.log("[alt] build=" + alt.buildExit + " vitestExit=" + alt.vitestExit + " tests=" + alt.passed + "/" + alt.total + " ok=" + alt.ok + (alt.failedTests.length ? " :: " + alt.failedTests.slice(0, 5).join(" | ") : ""));
}
const report = { generatedAt: new Date().toISOString(), command: "npm run val:faults", faults, alt, ok: faults.length > 0 && faults.every((f) => f.ok) && (!alt || alt.ok) };
writeJson(outPath, report);
console.log("faults report: " + path.relative(ROOT, outPath) + (report.ok ? "  OK" : "  NOT_OK"));
process.exit(report.ok ? 0 : 1);