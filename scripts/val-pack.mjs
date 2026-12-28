// npm run val:pack：核对题包四件套、锁版依赖、入口文件、对照变体与授权文件；写 reports/kit.json。
import fs from "node:fs";
import path from "node:path";
import { ROOT, REPORTS, fileSha256, writeJson, parseArgs } from "./lib/kit.mjs";

const args = parseArgs(process.argv.slice(2));
const outPath = args.out ? path.resolve(ROOT, String(args.out)) : path.join(REPORTS, "kit.json");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const checks = [];
function check(name, ok, detail) { checks.push({ name, ok: !!ok, detail: detail === undefined ? null : detail }); }

const requiredFiles = [
  "TASK.md", "README.md", "package.json", "package-lock.json", "vitest.config.mjs",
  "workspace/package.json", "workspace/package-lock.json", "workspace/next.config.mjs", "workspace/tsconfig.json",
  "workspace/src/app/api/[...path]/route.ts", "workspace/src/app/login/actions.ts", "workspace/src/app/login/page.tsx",
  "workspace/src/app/items/page.tsx", "workspace/src/app/items/[id]/page.tsx", "workspace/src/app/points/page.tsx",
  "workspace/src/app/audit/page.tsx", "workspace/src/app/receivers/page.tsx", "workspace/tests/baseline.test.mjs",
  "solution/package.json", "solution/package-lock.json", "solution/next.config.mjs", "solution/tsconfig.json",
  "solution/src/app/api/[...path]/route.ts", "solution/src/app/login/actions.ts", "solution/src/app/login/page.tsx",
  "solution/src/lib/domain/items.ts", "solution/src/lib/domain/pickup.ts", "solution/src/lib/domain/flow.ts",
  "solution/src/lib/domain/points.ts", "solution/src/lib/domain/disputes.ts", "solution/src/lib/photos.ts",
  "solution/src/app/items/page.tsx", "solution/src/app/items/[id]/page.tsx", "solution/src/app/appointments/page.tsx",
  "solution/src/app/tasks/page.tsx", "solution/src/app/points/page.tsx", "solution/src/app/disputes/page.tsx",
  "solution/src/app/audit/page.tsx", "solution/src/app/admin/page.tsx", "solution/src/app/exchanges/page.tsx",
  "solution/tests/baseline.test.mjs",
  "grader/helpers.mjs", "grader/flow.mjs", "grader/01-regression.test.mjs", "grader/02-core.test.mjs",
  "grader/03-advanced.test.mjs", "grader/ui.test.mjs", "grader/README.md", "grader/REVIEW.md",
  "rights/LICENSE", "rights/LICENSE-DOCS.md", "rights/PROVENANCE.md", "rights/THIRD_PARTY.md", "rights/dependency-licenses.json",
  "variants/alt/package.json", "variants/alt/README.md",
  "scripts/val-pack.mjs", "scripts/val-replay.mjs", "scripts/val-verify.mjs", "scripts/val-faults.mjs", "scripts/val-origin.mjs",
];
const missing = requiredFiles.filter((f) => !exists(f));
check("四件套与关键文件齐全", missing.length === 0, { required: requiredFiles.length, missing });

const wsPkg = exists("workspace/package.json") ? JSON.parse(fs.readFileSync(path.join(ROOT, "workspace/package.json"), "utf8")) : null;
const solPkg = exists("solution/package.json") ? JSON.parse(fs.readFileSync(path.join(ROOT, "solution/package.json"), "utf8")) : null;
check("初始工程与参考解依赖声明一致", !!wsPkg && !!solPkg && JSON.stringify(wsPkg.dependencies) === JSON.stringify(solPkg.dependencies) && JSON.stringify(wsPkg.devDependencies) === JSON.stringify(solPkg.devDependencies));
const lockSame = exists("workspace/package-lock.json") && exists("solution/package-lock.json") && fileSha256(path.join(ROOT, "workspace/package-lock.json")) === fileSha256(path.join(ROOT, "solution/package-lock.json"));
check("锁文件一致（同一依赖树）", lockSame);
check("锁文件锁定 next/react/sharp 精确版本", !!(solPkg && solPkg.dependencies.next && solPkg.dependencies.react && solPkg.dependencies.sharp));
check("初始工程不含新功能域代码", !exists("workspace/src/lib/domain/pickup.ts") && !exists("workspace/src/lib/domain/flow.ts") && !exists("workspace/src/lib/domain/disputes.ts"));
check("参考解含六块功能域", ["items", "pickup", "flow", "points", "disputes"].every((d) => exists("solution/src/lib/domain/" + d + ".ts")));
const taskText = exists("TASK.md") ? fs.readFileSync(path.join(ROOT, "TASK.md"), "utf8") : "";
check("任务说明包含验收标准五条", ["任务说明", "初始 workspace", "参考解", "verifier", "来源与授权"].every((k) => taskText.includes(k)) && taskText.length > 6000, { chars: taskText.length });
const graderFiles = exists("grader") ? fs.readdirSync(path.join(ROOT, "grader")).filter((f) => f.endsWith(".test.mjs")) : [];
const testIds = new Set();
for (const f of graderFiles) {
  const txt = fs.readFileSync(path.join(ROOT, "grader", f), "utf8");
  for (const m of txt.matchAll(/test\("([A-Z]+-\d+)/g)) testIds.add(m[1]);
}
const apiIds = [...testIds].filter((x) => /^(REG|API)-/.test(x));
const uiIds = [...testIds].filter((x) => /^UI-/.test(x));
check("验收用例数量充足", apiIds.length >= 24 && uiIds.length >= 5, { api: apiIds.length, ui: uiIds.length, ids: [...testIds].sort() });

const faultRoot = path.join(ROOT, "variants", "faults");
const faultDirs = fs.existsSync(faultRoot) ? fs.readdirSync(faultRoot).filter((d) => fs.existsSync(path.join(faultRoot, d, "manifest.json"))) : [];
const faultManifests = faultDirs.map((d) => { try { return Object.assign({ id: d }, JSON.parse(fs.readFileSync(path.join(faultRoot, d, "manifest.json"), "utf8"))); } catch (e) { return { id: d, error: String(e) }; } });
check("缺陷副本不少于 8 个且各有清单", faultDirs.length >= 8 && faultManifests.every((m) => Array.isArray(m.expectFailAny) && m.expectFailAny.length > 0 && !m.error), { count: faultDirs.length, faults: faultManifests.map((m) => ({ id: m.id, expectFailAny: m.expectFailAny })) });
const altPkg = exists("variants/alt/package.json");
check("另有一份正确实现（等价实现）", !!altPkg);

const report = { generatedAt: new Date().toISOString(), command: "npm run val:pack", ok: checks.every((c) => c.ok), checks, counts: { requiredFiles: requiredFiles.length, missing: missing.length, graderFiles: graderFiles.length, apiTests: apiIds.length, uiTests: uiIds.length, faults: faultDirs.length } };
writeJson(outPath, report);
for (const c of checks) console.log((c.ok ? "PASS " : "FAIL ") + c.name + (c.ok ? "" : " :: " + JSON.stringify(c.detail).slice(0, 500)));
console.log("kit report: " + path.relative(ROOT, outPath) + (report.ok ? "  OK" : "  NOT_OK"));
process.exit(report.ok ? 0 : 1);
