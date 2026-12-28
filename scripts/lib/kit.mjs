// 题包验证脚本公共设施：只使用 Node 22 标准库；临时目录默认位于系统临时目录，可用 BAILU_TMP 覆盖。
import { spawnSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const HOST = process.env.BAILU_VAL_HOST || ["127", "0", "0", "1"].join(".");
export const TMP = process.env.BAILU_TMP || path.join(os.tmpdir(), "bailu-19214");
export const REPORTS = path.join(ROOT, "reports");
export const LOGS = path.join(REPORTS, "logs");
export const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
export const EXCLUDE_NAMES = new Set(["node_modules", ".next", "data", ".git", "_probe.mjs", "build.log", "probe.out", "probe.err", "test.log"]);

export function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
export function nowStamp() { return new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14); }
export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
export function sha256(text) { return crypto.createHash("sha256").update(text).digest("hex"); }
export function fileSha256(p) { return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"); }

export function copyProject(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  ensureDir(dst);
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (from) => {
      const rel = path.relative(src, from);
      if (!rel) return true;
      const parts = rel.split(path.sep);
      return !parts.some((part) => EXCLUDE_NAMES.has(part));
    },
  });
}

export function copyOverlay(src, dst) {
  const rec = (rel) => {
    const dir = rel ? path.join(src, rel) : src;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? rel + "/" + ent.name : ent.name;
      const s = path.join(src, r), d = path.join(dst, r);
      if (ent.isDirectory()) { fs.mkdirSync(d, { recursive: true }); rec(r); }
      else if (ent.isFile()) { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(s, d); }
    }
  };
  rec("");
}

export function junction(target, linkPath) {
  fs.rmSync(linkPath, { recursive: true, force: true });
  fs.symlinkSync(target, linkPath, process.platform === "win32" ? "junction" : "dir");
}

export function runSync(cmd, args, opts = {}) {
  const started = Date.now();
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd || ROOT,
    env: Object.assign({}, process.env, opts.env || {}),
    encoding: "utf8",
    timeout: opts.timeoutMs || 600000,
    maxBuffer: 64 * 1024 * 1024,
    shell: opts.shell === true,
  });
  let out = ((r.stdout || "") + (r.stderr || "")).trim();
  if (r.error) out = (out + "\n[spawn error] " + String(r.error.message || r.error)).trim();
  return { status: r.status === null ? -1 : r.status, out, elapsedMs: Date.now() - started };
}

export function runNpm(args, opts = {}) {
  if (process.platform === "win32") return runSync([NPM].concat(args).join(" "), [], Object.assign({}, opts, { shell: true }));
  return runSync(NPM, args, opts);
}

export function writeLog(name, content) {
  ensureDir(LOGS);
  const p = path.join(LOGS, name);
  fs.writeFileSync(p, content, "utf8");
  return p;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, HOST, () => { const port = srv.address().port; srv.close(() => resolve(port)); });
  });
}

export async function waitHealthy(base, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(base + "/api/meta");
      if (res.ok) return true;
      last = "HTTP " + res.status;
    } catch (e) { last = String(e.message || e); }
    await sleep(300);
  }
  throw new Error("服务未在时限内健康就绪：" + last);
}

export async function startServer(projectDir, dataDir, port, healthTimeoutMs = 240000) {
  ensureDir(dataDir);
  const nextBin = path.join(projectDir, "node_modules", "next", "dist", "bin", "next");
  const logs = { out: "", err: "" };
  const child = spawn(process.execPath, [nextBin, "start", "-p", String(port), "-H", HOST], {
    cwd: projectDir,
    env: Object.assign({}, process.env, { BAILU_DATA_DIR: dataDir, NODE_ENV: "production" }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => { logs.out += d.toString(); });
  child.stderr.on("data", (d) => { logs.err += d.toString(); });
  const base = "http://" + HOST + ":" + port;
  try {
    await waitHealthy(base, healthTimeoutMs);
  } catch (e) {
    try { child.kill(); } catch (e2) {}
    await sleep(300);
    throw new Error(e.message + "\n--- server stdout ---\n" + logs.out.slice(-1000) + "\n--- server stderr ---\n" + logs.err.slice(-1500));
  }
  async function stop() {
    try { child.kill(); } catch (e) {}
    await sleep(400);
    return { out: logs.out, err: logs.err };
  }
  return { base, stop, logs, child };
}

export function runVitest(baseUrl, reportFile, filters = [], timeoutMs = 600000) {
  const vitestBin = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");
  if (!fs.existsSync(vitestBin)) throw new Error("缺少 verifier 依赖，请先在仓库根目录运行 npm ci");
  const args = [vitestBin, "run", "--config", path.join(ROOT, "vitest.config.mjs"), "--reporter=json", "--outputFile=" + reportFile].concat(filters);
  const r = runSync(process.execPath, args, { cwd: ROOT, timeoutMs, env: { GRADER_BASE_URL: baseUrl, NO_COLOR: "1", CI: "1" } });
  let report = null;
  try { report = JSON.parse(fs.readFileSync(reportFile, "utf8")); } catch (e) {}
  const tests = [];
  if (report && Array.isArray(report.testResults)) {
    for (const file of report.testResults) {
      for (const a of file.assertionResults || []) tests.push({ name: a.title, status: a.status, file: path.basename(file.name || "") });
    }
  }
  const passed = tests.filter((t) => t.status === "passed").length;
  const failed = tests.filter((t) => t.status !== "passed").length;
  return { status: r.status, out: r.out, elapsedMs: r.elapsedMs, report, tests, passed, failed, total: tests.length };
}

export function summarizeTests(tests) {
  return tests.map((t) => ({ name: t.name, status: t.status }));
}

export function writeJson(p, obj) { ensureDir(path.dirname(p)); fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n", "utf8"); }

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) { out[key] = next; i++; } else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

export async function ensureNpmDeps(projectDir, label) {
  const nm = path.join(projectDir, "node_modules");
  if (fs.existsSync(path.join(nm, "next", "package.json"))) return { status: 0, out: "(node_modules 已存在，跳过安装)", elapsedMs: 0, skipped: true };
  const r = runNpm(["ci", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: projectDir, timeoutMs: 900000 });
  writeLog("deps-" + label + ".log", r.out);
  return r;
}
export function cleanupDir(dir) {
  try {
    const nm = path.join(dir, "node_modules");
    if (fs.existsSync(nm)) { try { const st = fs.lstatSync(nm); if (st.isSymbolicLink()) fs.unlinkSync(nm); } catch (e) {} }
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {}
}