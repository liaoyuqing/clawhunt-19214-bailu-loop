// npm run val:origin：核对来源与授权文件、依赖许可清单、密钥与禁词卫生；写 reports/origin.json。
import fs from "node:fs";
import path from "node:path";
import { ROOT, REPORTS, writeJson, parseArgs } from "./lib/kit.mjs";

const args = parseArgs(process.argv.slice(2));
const outPath = args.out ? path.resolve(ROOT, String(args.out)) : path.join(REPORTS, "origin.json");
const checks = [];
function check(name, ok, detail) { checks.push({ name, ok: !!ok, detail: detail === undefined ? null : detail }); }
const read = (rel) => fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel), "utf8") : "";
const license = read("rights/LICENSE");
const docs = read("rights/LICENSE-DOCS.md");
const prov = read("rights/PROVENANCE.md");
const third = read("rights/THIRD_PARTY.md");
check("代码 MIT 许可文本完整", license.includes("MIT License") && license.includes("Permission is hereby granted, free of charge") && license.includes("THE SOFTWARE IS PROVIDED"));
check("文档/数据/题面 CC BY 4.0 且明示 AI 训练、评测与改写", /CC BY 4\.0/.test(docs) && /Creative Commons Attribution 4\.0/.test(docs) && docs.includes("AI") && docs.includes("训练") && docs.includes("评测") && docs.includes("改写"));
check("来源说明覆盖各产物路径与合成数据声明", ["workspace/", "solution/", "grader/", "TASK.md", "variants/", "rights/"].every((k) => prov.includes(k)) && prov.includes("原创") && prov.includes("合成") && prov.includes("无真实") && prov.includes("AI 训练") && prov.includes("改写"));
check("第三方依赖说明列出直接依赖与许可", ["next", "react", "react-dom", "sharp", "typescript", "vitest", "playwright"].every((k) => third.includes(k)) && third.includes("MIT") && third.includes("Apache-2.0"));
let inventory = null;
try { inventory = JSON.parse(read("rights/dependency-licenses.json")); } catch (e) {}
const entries = inventory && Array.isArray(inventory.packages) ? inventory.packages : [];
check("依赖许可清单已生成且覆盖完整", entries.length >= 60 && entries.every((p) => p.name && p.version && p.license), { packages: entries.length });
check("许可清单包含本仓库直接依赖", ["next", "react", "react-dom", "sharp", "typescript", "vitest", "playwright"].every((k) => entries.some((p) => p.name === k)));

// 卫生扫描：仓库（含题包产物）不得出现平台凭据、GitHub token 或 Authorization Bearer 头
const scanRoots = ["TASK.md", "README.md", "workspace/src", "workspace/tests", "solution/src", "solution/tests", "grader", "scripts", "rights", "variants/alt/src", "variants/faults"];
const secretHits = [];
const walk = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    if (/(^|[\\/])(node_modules|\.next|data|\.git)$/.test(rel)) return;
    for (const name of fs.readdirSync(abs)) walk(rel + "/" + name);
  } else if (st.isFile() && /\.(ts|tsx|mjs|js|json|md|sql|css|txt|webp)$/i.test(rel)) {
    const txt = fs.readFileSync(abs, "utf8");
    if (/cph_[A-Za-z0-9]|gh[pou]_[A-Za-z0-9]{10,}|Authorization:\s*Bearer/i.test(txt)) secretHits.push(rel);
  }
};
for (const r of scanRoots) walk(r);
check("题包源文件不含平台凭据或 Authorization Bearer 头", secretHits.length === 0, { secretHits });
const internalLeak = ["problem.json", "REQUIREMENT.md", "session-id.txt"].filter((f) => fs.existsSync(path.join(ROOT, f)));
check("仓库根目录未混入内部订单文件", internalLeak.length === 0, { internalLeak });
const report = { generatedAt: new Date().toISOString(), command: "npm run val:origin", ok: checks.every((c) => c.ok), checks, counts: { dependencyPackages: entries.length } };
writeJson(outPath, report);
for (const c of checks) console.log((c.ok ? "PASS " : "FAIL ") + c.name + (c.ok ? "" : " :: " + JSON.stringify(c.detail).slice(0, 500)));
console.log("origin report: " + path.relative(ROOT, outPath) + (report.ok ? "  OK" : "  NOT_OK"));
process.exit(report.ok ? 0 : 1);