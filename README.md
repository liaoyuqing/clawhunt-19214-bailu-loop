# 白鹭 · 社区旧物循环站：Next.js 全栈功能开发题包

原创的 AI 训练与评测题目包：**任务说明 + 初始 workspace + 参考解 + 独立 verifier + 反规避对照 + 来源与授权**。场景是虚构的三个社区旧物循环站（登记与照片、预约取件与运力调度、接收方匹配与置换、积分激励、争议退回、角色权限与只追加审计）。全部人物、站点、物品、照片、流水与审计均为合成数据，不含真实生产数据、有效凭证或个人隐私。

- 题面入口：`TASK.md`（背景、三轮反馈、接口与界面契约、验收标准、运行方式）
- 初始工程：`workspace/`（可独立启动，保留旧功能；新功能尚缺）
- 参考解：`solution/`（完整实现，含迁移式建表、确定性种子、锁文件与基线测试）
- 独立验收器：`grader/`（Vitest API 与 Playwright UI，共 29 项；复核记录 `grader/REVIEW.md`；评分口径 `grader/RUBRIC.md`）
- 对照：`variants/faults/`（10 个缺陷副本）、`variants/alt/`（等价正确实现）
- 授权与来源：`rights/`（MIT 代码 + CC BY 4.0 文档/数据，明示 AI 训练、评测与改写许可）
- 报告：`reports/`（`kit.json`、`replay.json`、`verify.json`、`faults.json`、`origin.json` 与 `reports/logs/` 原始日志）

## 环境要求

- Node.js 22.x（使用内置 `node:sqlite`，无需数据库服务或中间件）、npm 10+；本次实测 Windows x64、Node v22.22.2、npm 11.12.1。
- 运行时不访问外网、不需要账号/云服务/管理员权限；只需要可写的数据目录与回环端口。
- 首次安装依赖需访问 npm 源：根目录（验证器依赖：sharp、vitest、playwright）、`workspace/`、`solution/` 各执行 `npm ci`。
- Playwright 浏览器二进制不随仓库分发；首次跑 UI 验收前执行 `npx playwright install chromium`（本次实测 Chromium 1260，Playwright 1.66.1）。

## 一键验证

```text
npm ci
npx playwright install chromium          # 首次
npm run val:pack                         # 四件套、锁版依赖、入口、对照清单 -> reports/kit.json
npm run val:replay                       # 初始工程全新副本启动两遍：旧功能可用、新功能尚缺、初态一致 -> reports/replay.json
npm run val:verify                       # 参考解 + 初始工程：安装、构建、基线自检、29 项黑盒验收 -> reports/verify.json
npm run val:faults                       # 10 个缺陷副本均须失败 + 等价实现 alt 须全过 -> reports/faults.json
npm run val:origin                       # 许可、来源、依赖清单、卫生 -> reports/origin.json
```

说明：`val:verify` 与 `val:replay` 默认在系统临时目录创建全新副本并执行 `npm ci --prefer-offline`、生产构建、基线自检与黑盒验收；调试时可加 `-- --reuse-deps` 复用本机已安装依赖（junction）。`val:faults` 会自动确保 `solution/node_modules` 存在，再以临时副本 + `next build` 逐个复跑缺陷副本与等价实现（API 用例；等价实现额外跑 UI 用例）。临时目录默认位于系统临时目录，可用 `BAILU_TMP` 指定；运行后自动清理。

## 目录

```text
TASK.md                    公开题面（三轮反馈 + 接口/界面契约 + 验收标准）
README.md                  本说明
workspace/                 初始工程（Next.js 15 App Router + React 19 + TypeScript + node:sqlite + sharp）
  src/app/api/[...path]/route.ts     仅基线接口：会话、元数据、登记/列表/详情、积分只读、接收方、审计
  tests/baseline.test.mjs            旧功能基线自检 7 项
solution/                  参考解（新增：照片流水线、受理快照与修订单、预约与派单、取件任务与交接、
                           匹配/交运/签收、置换成交、积分入账/冲正/调整/规则版本、争议与回避裁定、角色与审计）
grader/                    独立验收器（helpers/flow/01-regression/02-core/03-advanced/ui、README、RUBRIC、REVIEW）
variants/alt/              等价正确实现（request_log 幂等表 + 流水投影余额）
variants/faults/           10 个缺陷副本（overlay 补丁 + manifest）
scripts/                   val:pack / val:replay / val:verify / val:faults / val:origin 运行器
rights/                    LICENSE（MIT）、LICENSE-DOCS（CC BY 4.0）、PROVENANCE、THIRD_PARTY、dependency-licenses.json
reports/                   实跑生成的报告与 logs/ 原始日志
```

## 题目包要点

- `TASK.md` 以三轮社区反馈交代规则：第一轮登记与受理（禁收目录、照片校验与脱敏、不可变快照、修订单）；第二轮取件、去向与置换（半开时段、冲突 409、运力三要素与并发派单、取件员隔离、双方交接快照、调度退件、匹配余量、接收方签收与越权、置换锁定与并发）；第三轮积分、争议与权限（公开规则公式与版本、请求号幂等与唯一入账、调整单双人复核、72 小时争议、主管回避、退回逆向交接与冲正、只追加审计与越权记录）。
- 初态数据：3 站点、6 类别、39 个合成身份（24 居民、4 取件员、3 接收方、3 登记员、3 调度员、2 主管）、3 家接收方（配额 40）、8 个合成楼牌、58 件历史物品（48 件带接收流转、6 件置换、4 件拒收）与对应积分流水、争议、审计。种子固定锚点时间，确定性生成。
- 验收器只走 HTTP、Cookie、合成图片（含带 EXIF 方向的 JPEG）与页面 `data-testid`，不 import 被测源码；不设毫秒阈值；覆盖旧功能回归、角色越权（含被拒审计）、半开时段边界、并发派单/置换、幂等重放、元数据剥离、移动端上传与键盘操作。
- 评分口径见 `grader/RUBRIC.md`：29 项中关键必过项任一失败即未达标；初始工程通过 6/29（旧功能 4 项 + API-24 的无接口部分 + UI-01），缺陷副本均在预期用例失败，等价实现 alt 全过。

## 来源与授权（摘要）

原创代码 MIT；题面、文本、合成数据、验收材料 CC BY 4.0，**明确授权 AI 训练、评测、再分发及改写加工**。逐路径来源、作者、生成方式与修改痕迹见 `rights/PROVENANCE.md`；第三方 npm 依赖 158 个包的许可清单见 `rights/THIRD_PARTY.md` 与 `rights/dependency-licenses.json`。无真实数据、凭证、隐私或无权第三方内容。仓库根目录与公开内容不包含内部订单文件、会话标识、平台凭据或授权头。
