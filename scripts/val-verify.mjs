// npm run val:verify：对参考解与初始工程各做全新副本安装、构建、旧基线自检，并运行独立黑盒 verifier（Vitest API + Playwright UI）。
import path from "node:path";
import { ROOT, TMP, REPORTS, copyProject, junction, runNpm, writeLog, runVitest, writeJson, parseArgs, freePort, startServer, nowStamp, cleanupDir, summarizeTests } from "./lib/kit.mjs";

const args = parseArgs(process.argv.slice(2));
const targets = args.target ? [String(args.target)] : (args._.length ? args._ : ["solution", "workspace"]);
const outPath = args.out ? path.resolve(ROOT, String(args.out)) : path.join(REPORTS, "verify.json");
const stamp = nowStamp();

function logLine(logs, label, r) { logs.push("### " + label + " (exit=" + r.status + ", " + Math.round(r.elapsedMs / 100)/10 + "s)\n" + r.out + "\n"); }

async function verifyTarget(target) {
  const srcDir = path.join(ROOT, target);
  const tmpBase = path.join(TMP, "verify-" + target + "-" + stamp);
  const proj = path.join(tmpBase, "app");
  const dataDir = path.join(tmpBase, "runtime-data");
  const reportFile = path.join(tmpBase, "vitest.json");
  const logs = [];
  const result = { target, srcDir: path.relative(ROOT, srcDir), install: null, buildExit: null, baselineExit: null, vitestExit: null, total: 0, passed: 0, failed: 0, tests: [], failedTests: [], expectationsMet: false, notes: [] };
  try {
    copyProject(srcDir, proj);
    const keepDeps = args["reuse-deps"] === true || args["skip-install"] === true;
    if (keepDeps) {
      junction(path.join(srcDir, "node_modules"), path.join(proj, "node_modules"));
      result.install = { status: 0, skipped: true, out: "复用本机已安装依赖（--reuse-deps）" };
    } else {
      const inst = runNpm(["ci", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: proj, timeoutMs: 900000 });
      result.install = { status: inst.status, elapsedMs: inst.elapsedMs };
      logLine(logs, "install", inst);
      writeLog("verify-" + target + "-install.log", inst.out);
    }
    if (result.install.status !== 0) { result.notes.push("依赖安装失败"); return result; }
    const build = runNpm(["run", "build"], { cwd: proj, timeoutMs: 600000 });
    result.buildExit = build.status;
    logLine(logs, "build", build);
    writeLog("verify-" + target + "-build.log", build.out);
    if (build.status !== 0) { result.notes.push("生产构建失败"); return result; }
    const base = runNpm(["test"], { cwd: proj, timeoutMs: 300000 });
    result.baselineExit = base.status;
    logLine(logs, "npm test", base);
    writeLog("verify-" + target + "-baseline.log", base.out);
    const port = await freePort();
    const server = await startServer(proj, dataDir, port);
    let vt;
    try {
      vt = runVitest(server.base, reportFile);
    } finally {
      const sl = await server.stop();
      writeLog("verify-" + target + "-server.log", sl.out + "\n" + sl.err);
    }
    result.vitestExit = vt.status;
    result.total = vt.total; result.passed = vt.passed; result.failed = vt.failed;
    result.tests = summarizeTests(vt.tests);
    result.failedTests = vt.tests.filter((t) => t.status !== "passed").map((t) => t.name);
    logLine(logs, "vitest", { status: vt.status, out: vt.out, elapsedMs: vt.elapsedMs });
    writeLog("verify-" + target + "-vitest.log", vt.out);
    if (vt.report) writeJson(path.join(REPORTS, "verify-" + target + "-vitest.json"), vt.report);
    if (target === "solution") {
      const mustAll = ["REG-01", "REG-02", "REG-03", "REG-04"];
      const passedNames = vt.tests.filter((t) => t.status === "passed").map((t) => t.name);
      result.expectationsMet = vt.status === 0 && vt.failed === 0 && vt.total >= 20 && result.baselineExit === 0 && mustAll.every((p) => passedNames.some((n) => n.startsWith(p)));
    } else {
      const failedNames = vt.tests.filter((t) => t.status !== "passed").map((t) => t.name);
      const passedNames = vt.tests.filter((t) => t.status === "passed").map((t) => t.name);
      const oldPass = ["REG-01", "REG-02", "REG-03", "REG-04", "UI-01"].every((p) => passedNames.some((n) => n.startsWith(p)));
      const newFail = ["API-05", "API-06", "API-08", "API-09", "API-15", "UI-02"].every((p) => failedNames.some((n) => n.startsWith(p)));
      result.expectationsMet = vt.status !== 0 && result.baselineExit === 0 && oldPass && newFail;
      result.notes.push("初始工程预期：旧功能基线通过，新功能用例失败");
    }
    return result;
  } catch (e) {
    result.notes.push("异常：" + String(e && e.stack || e).slice(0, 1500));
    return result;
  } finally {
    if (args.keep !== true) cleanupDir(tmpBase);
  }
}

const results = [];
for (const t of targets) results.push(await verifyTarget(t));
const report = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: process.platform + "-" + process.arch,
  command: "npm run val:verify" + (args["reuse-deps"] ? " -- --reuse-deps" : ""),
  targets: results,
  ok: results.every((r) => r.expectationsMet),
};
writeJson(outPath, report);
for (const r of results) {
  console.log("[" + r.target + "] install=" + (r.install ? r.install.status : "-") + " build=" + r.buildExit + " baseline=" + r.baselineExit + " verifierExit=" + r.vitestExit + " tests=" + r.passed + "/" + r.total + " expectationsMet=" + r.expectationsMet);
  if (r.failedTests.length) console.log("  failed: " + r.failedTests.join(" | ").slice(0, 1600));
  for (const n of r.notes) console.log("  note: " + n.slice(0, 400));
}
console.log("verify report: " + path.relative(ROOT, outPath) + (report.ok ? "  OK" : "  NOT_OK"));
process.exit(report.ok ? 0 : 1);