# 独立复核记录（REVIEW-AC3）

## 复核角色与范围声明

- 角色：独立上下文子代理 `delivery-19214/kit-reviewer`，工作根目录：本单工作目录。
- 声明：本复核人未参与本单参考解、初始工程或验收器的编码，只读复核；本记录不是外部人类工程师签核，也不冒充人类签署。
- 复核范围：`TASK.md`、`grader/README.md`、`grader/RUBRIC.md`、`grader/01-regression.test.mjs`、`grader/02-core.test.mjs`、`grader/03-advanced.test.mjs`、`grader/ui.test.mjs`、`grader/helpers.mjs`、`grader/flow.mjs`；为核对断言对应关系另只读了 `solution/src/app/api/[...path]/route.ts`、`solution/src/lib/domain/*.ts`，并交叉核对了初始工程与参考解的种子数据、`scripts/val-replay.mjs`/`val-faults.mjs`/`lib/kit.mjs`、`variants/alt`/`variants/faults` 及已落盘的 `reports/*.json`。
- 写入范围：第一轮新建本文件，第二、三轮仅更新本文件；未修改任何其它文件。三轮均未执行 `npm build/npm test/val:*`，未读取或写入运行时数据库。

## 复核方法（第一轮；后续轮次见文末修订记录）

1. 以 `TASK.md` 为唯一公开契约基线，逐条对照验收器中的路径、方法、角色、状态机、错误码、成功状态码、响应字段、`data-testid` 与界面结构。
2. 用源码静态检索核对依赖与导入：验收器仅 import `vitest`、`sharp`、`playwright` 及本地 `helpers.mjs`/`flow.mjs`，以 HTTP、合成 Cookie、合成图片和浏览器 DOM 访问被测应用；未见 import 被测源码、读取工程文件、访问 SQLite/数据库或读取运行时数据目录。
3. 核对测试间状态：默认 Vitest 配置为单进程、文件串行、用例串行（`vitest.config.mjs`），因此全量固定顺序下结果可复现；但逐个用例检查了共享数据库、共享槽位游标、硬编码版本和跨用例取任务等依赖。
4. 读取已有报告而不复跑：`reports/verify-solution-trial.json`、`verify-workspace-trial.json`、`replay-trial.json`、`faults.json` 及对应日志。凡报告状态均注明为“既有报告”，不表述为本复核运行所得。
5. 对 `variants/alt` 做逐文件 SHA-256 比较，确认其与参考解的差异范围；对缺陷副本只读其 manifest 和 overlay 差异。

## 复核范围结论摘要

| 检查项 | 结论 | 摘要 |
| --- | --- | --- |
| 1. 黑盒性 | 通过 | 未发现 import 被测源码或读数据库；只走公开 HTTP/Cookie/合成图片/浏览器 DOM。 |
| 2. 新功能断言与 TASK 一致性 | 通过 | TASK §3.1 已补充状态类错误码（含 `ITEM_NOT_ACCEPTED`、`TASK_STATE`、`APPOINTMENT_STATE`）；本复核提取的 45 个错误码断言全部可在 TASK 检索到，无缺失。 |
| 3. 测试顺序、共享状态与偶发 | 通过 | API-13 自建数据、API-21 从元数据推导版本、`nextSlot` 统一取第 3 天、UI-05 已无固定休眠且改为等待公开行 testid；共享单实例边界已披露。 |
| 4. AC 1–5 与反规避覆盖 | 通过（限制已披露） | 最终 `verify.json`（2026-12-28T21:15:18Z）：参考解 29/29、初始工程 6/29（预期）；`faults.json`（21:05:37Z）：10/10 命中、`ok:true`、`alt` 29/29（含新 UI-05）；配额、班次、数据库触发器未测已披露。 |
| 5. 已知边界披露 | 通过 | README 与 `variants/alt/README.md` 已补齐浏览器、并发、时限、照片边界、UI 覆盖、未测规则和 alt 同源披露。 |

## 发现清单

> 下表状态及 F-01…F-08 的处理状态已更新到第三轮；各发现下方的详细证据保留首轮原文，后续轮次证据见文末修订记录。

| 编号 | 级别 | 问题（简） | 处理状态 |
| --- | --- | --- | --- |
| F-01 | P0 | 初始工程与参考解种子不一致，验收用例硬编码参考解种子 | 已修复 |
| F-02 | P1 | 响应字段、精确成功状态码与部分错误码/优先级未在 TASK 写明却被硬断言 | 已修复 |
| F-03 | P1 | UI 用例依赖 TASK 未约定的 HTML 标签与中文文案 | 已修复 |
| F-04 | P1 | 用例间存在共享状态/顺序依赖，且 UI-05 使用固定等待 | 已修复/已披露 |
| F-05 | P1 | 反规避报告未闭环；alt 与参考解高度同源，等价实现证明偏弱 | 已修复/已披露 |
| F-06 | P1 | 多项明确规则未覆盖，README/RUBRIC 存在覆盖与错误码断言过述 | 已修复/已披露 |
| F-07 | P2 | 个别明确字段/边界断言偏弱 | 已修复/已披露 |
| F-08 | P2 | 设计边界披露不完整 | 已修复/已披露 |

### F-01（P0）初始工程与参考解种子不一致，验收器按隐藏种子断言

- **问题**：`workspace/src/lib/seed.ts:37-40` 中 `SH-P02` 载重 20kg，`SH-P03` 属 S2/东线/载重 30kg，`SH-P04` 属 S3；同文件 `58-62` 行 U-P03 属 S2、U-P04 属 S3。但 `solution/src/lib/seed.ts:37-40` 中 `SH-P02` 改为 25kg，`SH-P03` 改为 S1/西线/20kg，`SH-P04` 改为 S2；`58-62` 行 U-P03 属 S1、U-P04 属 S2。`TASK.md:19,110-111,115-116` 要求确定性种子并保留既有旧功能/接口，没有授权修改取件员班次、载重或站点归属，也没有在任何公开文档披露这两份种子不同。
- **证据（验收器依赖参考解种子）**：
  - `grader/02-core.test.mjs:220-221` 用 U-P03 对 S1 派单并断言 `409 ROUTE_MISMATCH`。按公开 `workspace` 种子 U-P03 属 S2，正确实现应先返回 `PICKER_WRONG_SITE`，该断言失败。
  - `grader/02-core.test.mjs:238-249` 用 `home×6` 共 24kg 断言 P01 超载、P02 成功。按公开 `workspace` 种子 P02 仅 20kg，正确实现应返回 `CAPACITY_EXCEEDED`，该断言失败。
  - `grader/flow.mjs:8-9,48-50` 的 S2 取件员固定为 `U-P04`。按公开 `workspace` 种子 U-P04 属 S3；因此使用 S2 居民 U-R11/U-R12/U-R14 的流程（API-16、API-21）在遵循公开种子的正确实现上会在派单阶段返回 `PICKER_WRONG_SITE`。
- **期望**：把参考解种子恢复为与公开 `workspace` 种子一致；或让验收器从公开 `/api/meta` 读取当时可用的取件员/班次数据并按“行为规则”构造断言，而不是依赖题面未公开的改动。若确实要改种子，必须在 `TASK.md` 公开并在初始工程同步修改，但不能借此破坏旧契约。
- **处理状态**：已修复（第二轮复核）。

### F-02（P1）未公开的响应结构、精确成功状态码和错误优先级被硬断言

- **问题**：`TASK.md:58` 只约定“成功响应为 HTTP 2xx 且 JSON 含 `ok: true` 与数据字段”，仅 `TASK.md:81` 明确物品详情字段。验收器却在大量新接口上要求未公开的精确状态码和响应字段；满足题面 2xx 的实现会因此失败。
- **证据**：
  - 精确成功码：`grader/02-core.test.mjs:104`/`:389`/`:406` 要求受理、匹配、签收恰为 200；`:429`/`:438` 要求发分及同请求号重放恰为 201；`:180` 要求创建预约恰为 201；`:45` 要求照片上传恰为 201；`grader/03-advanced.test.mjs:248` 要求规则发布恰为 201；`:204` 要求调整单创建恰为 201；`:93` 要求争议创建恰为 201。TASK 仅保证 2xx。
  - 未公开字段：`grader/02-core.test.mjs:133` 要求受理响应存在 `snapshot.snapshot.title/qty/condition/photos`；`:48-49` 要求上传响应含 `photos[].mime/width/height`；`:229` 要求派单响应含 `task.pickerId`；`:347` 要求交接含 `handover.registrationSnapshot.title`；`:431-434` 要求发分含 `entry.delta/kind/ruleVersion/userId`；`:455` 要求积分流水含 `refId`。`grader/03-advanced.test.mjs:145` 要求裁定响应顶层 `outcome`，`:168-170` 要求逆向交接含 `disputeId/receiverId/createdAt`，`:262` 要求发分含 `entry.ruleVersion/delta`，`:294-325` 要求审计含 `total` 且动作名恰为 `audit.read`/`rules.update`/`item.create`。这些字段均未在 TASK 第 3 节给出。
  - 未公开错误码/优先级：`grader/02-core.test.mjs:114` 对空拒收原因断言 `422 VALIDATION`，`:156` 对禁止的修订单字段断言 `422 VALIDATION`。TASK 只规定原因 2–300 字、修订单可改数量/成色/说明，未定义新上下文中的 `VALIDATION` 码。`grader/03-advanced.test.mjs:178-180` 对已产生 `EARN` 又被 `RETURN` 的物品再次发分，要求 `409 ITEM_NOT_RECEIVED`；但 `TASK.md:47` 同时规定已有入账再发返回 `409 ALREADY_AWARDED`，测试选择的优先级未公开。
  - `grader/03-advanced.test.mjs:343-344` 要求 `/api/points?userId=U-R02` 返回 200 并仍返回本人流水；TASK 只禁止凭查询参数读到他人流水，返回 403 或忽略参数都可能符合题面。
- **期望**：在 `TASK.md` 第 3 节补齐成功状态码、响应字段结构和歧义错误码优先级；或者放宽验收器为“任意 2xx + 明确公开的最小字段”，对多义错误码同时接受题面允许的取值。
- **处理状态**：已修复（第三轮复核）。

### F-03（P1）UI 验收依赖 TASK 未约定的 DOM 标签和中文文案

- **问题**：`TASK.md:86-91` 的界面契约只给了 `data-testid`、`role` 及少量属性。验收器却要求 `item-list` 下必须是 `<article>`、任务页必须存在 `<table>`，并硬断言状态/提示/报错中文文案。
- **证据**：
  - `grader/ui.test.mjs:70-72`、`:116` 使用 `[data-testid="item-list"] article`。一个按 TASK 使用 `<div data-testid="item-card-..." data-item-id ... data-category ...>` 的实现满足公开契约，却会使关键必过项 UI-02 失败（`grader/RUBRIC.md:16` 将 UI-02 列为必过项）。
  - `grader/ui.test.mjs:171` 在 `/tasks` 上先 `locator("table").waitFor()`。TASK 只约定行 `task-<id>` 与按钮 testid，未要求表格；用 div 列表渲染任务行的正确实现会失败 UI-05。
  - 文案：`grader/ui.test.mjs:94` 要求报错匹配 `/照片|图片/`，`:111` 要求 `/食品|不收/`，`:118` 要求“登记成功”，`:131` 要求“已受理”，`:134` 要求“成色良好”，`:163` 要求“已派单”，`:177` 要求“待出发”。TASK 只约定 `error-box`、`role="status"`、`item-detail-status` 等节点/角色，未约定这些中文文案。初始 `workspace/src/components/ui.tsx:7-10` 确有部分标签常量，但这不等于公开 UI 契约允许对文案做硬断言。
- **期望**：UI 断言改为只依赖 TASK 公布的 `data-testid`、`data-item-id`、`data-category`、`role` 及可见状态；若坚持 `<article>`/`<table>`/中文文案，应写入 `TASK.md` 第 4 节并在评分规则中说明。
- **处理状态**：已修复（第三轮复核）。

### F-04（P1）用例间存在共享状态/顺序依赖，负向可见性检查使用固定等待

- **问题**：验收器在同一被测服务、同一数据目录上串行运行 29 个用例；部分用例直接依赖前一用例或唯一运行次序。
- **证据**：
  - `grader/02-core.test.mjs:320-325` 的 API-13 通过标题“任务隔离测试旧物”和状态 `ASSIGNED` 查找任务，该任务由 `grader/02-core.test.mjs:284-302` 的 API-12 创建。单独运行 API-13 会直接报“未找到上一测试创建的任务”；API-12 失败也会级联导致 API-13 失败。
  - `grader/03-advanced.test.mjs:247-249` 硬断言新规则版本为 `v2`，依赖“初始库为 v1 且此前没有任何规则发布”。在同一数据目录重跑、改变测试顺序或任何先在测试中发布规则时，会变成 `v3` 并失败。
  - 测试共享服务与数据库；`vitest.config.mjs` 虽设置 `fileParallelism: false`、`singleFork: true`、`sequence.concurrent: false`，使全量固定顺序稳定，但这不是用例隔离，按文件/用例过滤运行和重跑不安全。
  - `grader/ui.test.mjs:172` 用 `waitForTimeout(600)` 后才断言 P02 任务行数量为 0，属于用固定睡眠做负向可见性检查，慢环境可能漏报或误报。
  - 已核对当前默认顺序下槽位/取件员繁忙未出现实际冲突：API 文件槽位游标处于第 1 天前部，UI-05 使用第 3 天最后一格，当前参考解全量运行未报告该冲突；此点不是现存偶发失败，但不应依赖。
- **期望**：让每个用例自建所需数据和身份，或每个测试文件/用例使用独立服务/数据库；API-13 自行通过夹具创建任务；规则版本从 `/api/meta` 或响应中取基线再断言递增；UI 负向断言改为等待网络/DOM 稳定并检查 API 结果，不依赖固定休眠。
- **处理状态**：已修复/已披露（第二轮复核）。

### F-05（P1）反规避报告当前未闭环，且 alt 等价实现证明偏弱

- **问题/证据**：截至本复核签署时，`reports/faults.json` 的 `generatedAt` 为 `2026-12-28T19:53:21.588Z`，顶层 `ok: false`。其中 `03-matched-reassign`、`06-dispute-still-award`、`09-hidden-button-only` 三个副本的 `vitestExit` 为 null、`total` 为 0，`notes` 均为“服务未在时限内健康就绪：fetch failed”；这是运行基础设施失败导致副本未实际执行，**不是**这三个缺陷的用例漏检（从 overlay 差异和断言方向看，若服务正常启动，对应预期用例应能区分）。其余 7 个副本命中预期，整体仍不能宣称“10 个缺陷副本全部验证通过”。脚本默认并发为 2（`scripts/val-faults.mjs:59`），服务健康等待 240 秒（`scripts/lib/kit.mjs:105-118`），当前运行环境下发生了启动/资源争用类失败。
  - `reports/faults.json` 中 `alt` 为 29/29 通过；但逐文件 SHA-256 比较显示：`variants/alt` 的 34 个 `src` 文件中 30 个与 `solution` 字节相同，仅 `src/app/api/[...path]/route.ts`、`src/lib/schema.ts`、`src/lib/seed.ts`、`src/lib/domain/points.ts` 不同。它共享了上述被改动的种子、全部 UI 与绝大多数领域逻辑，无法证明“不同正确实现”（尤其使用公开 `workspace` 种子、不同 DOM 标签或不同 UI 文案的实现）能通过。
- **期望**：修复启动/健康检查与并发运行（例如串行或重试并保留启动日志），重跑到 `faults.json` 顶层 `ok:true` 且 10/10 实际执行；把 `alt` 至少改为使用公开 `workspace` 种子并真正改变界面/用例相关契约实现，或明确其只是“局部替代实现”，并在 README/RUBRIC 同步披露。
- **处理状态**：已修复/已披露（第二轮复核）。

### F-06（P1）多项明确规则未覆盖，README/RUBRIC 覆盖与断言描述过述

- **问题**：以下 TASK 明确规则在验收器中无对应断言或无法触发：
  - `RECEIVER_QUOTA_FULL` 在 `grader/` 中完全不存在；API-14 只测类别、未知接收方、重复匹配和角色，未测配额满。`grader/README.md:37` 却把“余量”列入匹配覆盖。
  - `PICKER_NOT_ON_SHIFT` 在 `grader/` 中完全不存在；`grader/README.md:36` 把“班次”列入派单覆盖。公开种子中所有取件员班次为周一至周日 08:00–20:00，而可预约时段被限定在同日 08:00–20:00，故公开 API 无法构造“班次不覆盖”的输入，需种子或约定支持，否则该规则不可验收。
  - `IDEMPOTENCY_CONFLICT` 在 `grader/` 中完全不存在；`TASK.md:59` 明示同请求号不同内容返回 409，现有测试只覆盖同内容重放。
  - 审计数据库触发器：`TASK.md:54` 要求数据库层以触发器拒绝 `audit` 的 UPDATE/DELETE；`grader/03-advanced.test.mjs:316-321` 仅通过 HTTP 请求 PATCH/DELETE/POST，纯黑盒无法区分“没有修改接口”与“没有触发器”。缺陷副本 08 同时移除 HTTP 接口和触发器，不能单独证明触发器存在。
  - 错误码：`grader/RUBRIC.md:15` 声称“错误码与 HTTP 状态码按题面契约断言”。但 `APPOINTMENT_LOCKED`（`02-core.test.mjs:333-334` 只查 409）、`ITEM_NOT_SUBMITTED`（`:108-109`/`:119-120` 只查 409）、`NOT_PARTNER`（`03-advanced.test.mjs:24-27` 只查 403）、`NOT_DONATE_ITEM`/`NOT_EXCHANGE_ITEM`（`:76-77` 只查 409）、`ROLE_INVALID`（`:274-275` 只查 422）、`ADJUSTMENT_CLOSED`（`:225-226` 只查 409）均未断言精确码。
- **期望**：补测配额、班次、幂等冲突和数据库只追加触发器（可通过构造一个只缺触发器的缺陷副本验证）；若黑盒结构确实不能测数据库触发器，应在 README 明示“仅 HTTP 只追加，触发器未验证”，不要暗示已覆盖；修正 RUBRIC 第 15 行关于错误码的过述，或补齐精确码断言。
- **处理状态**：已修复/已披露（第二轮复核）。

### F-07（P2）个别明确字段与边界断言偏弱

- **问题/证据**：`grader/03-advanced.test.mjs:42-46` 重复确认邀约后只查状态 200、原 `deal.id` 和余额，没有断言 `TASK.md:43` 要求的 `repeated: true`；`:76-77` 非置换意向邀约只断言 409，未断言 `NOT_EXCHANGE_ITEM`。照片边界只验证小图 32×32、超 5MB+1、第 4 张和伪装图（`02-core.test.mjs:68-86`），未覆盖恰好/略小于 5MB、WebP 输入、超过 6000×6000 或 64×64 边界；72 小时争议只用远古种子项 `I-H-001` 验证逾期（`03-advanced.test.mjs:102-104`），未验证“以上一次 `receivedAt` 为准”的边界。README 已披露后两项中的时钟与元数据边界，但未披露这些具体缺口。
- **期望**：至少补 `repeated:true` 和 `NOT_EXCHANGE_ITEM` 断言；对照片/时限边界按成本补测或在 README 的边界清单中明确写为未覆盖。
- **处理状态**：已修复/已披露（第二轮复核）。

### F-08（P2）设计边界披露不完整

- **问题/证据**：`grader/README.md:43-50` 已如实披露：仅 Chromium（含 390×844）、同进程 `Promise.all` 并发、不推进系统时钟的 72 小时模拟、仅用 `sharp.metadata()` 检查元数据缺失、调整/规则/角色等只有 API 覆盖、无性能毫秒阈值。这部分披露是完整且可接受的。但未披露：验收器对成功状态码/响应字段/中文文案/HTML 标签的隐藏假设（F-02/F-03）、测试顺序与共享状态依赖（F-04）、配额/班次/幂等冲突/数据库审计触发器未覆盖（F-06）、`alt` 与参考解 30/34 源文件相同并共享改动种子（F-05）。
- **期望**：在 README“设计边界”和 RUBRIC 评分说明中补齐上述限制，避免把“已设计”误读为“已覆盖所有 TASK 子规则”。
- **处理状态**：已修复/已披露（第二轮复核）。

## 第一轮结论（历史，已被第二轮结论取代）

**AC3：暂不满足，不能签核通过。** 本复核确认验收器在形式上具备独立性：未 import 被测源码、未读数据库，只使用公开 HTTP、合成 Cookie、合成图片、浏览器 DOM；共有 29 个用例（4 个回归、20 个新功能 API、5 个 UI），对登记/照片/预约/派单/交接/匹配/置换/积分/争议/角色/审计等主要功能有实质正确性断言，且已有 `variants/alt` 和 10 个缺陷副本框架。

但存在 P0 级硬矛盾：公开 `workspace` 种子与参考解种子不同，验收器却又按参考解种子硬编码 U-P02/U-P03/U-P04 的载重和站点（F-01）。任何保留公开初始种子的正确实现都会在 API-10、API-16、API-21 等核心用例失败；这直接破坏 AC4“不同正确实现均通过”和题面一致性。另有 5 项 P1（未公开的 API/UI 契约、顺序依赖、反规避证据未闭环、覆盖缺口与过述）和 2 项 P2。

满足 AC3/可签核的条件：
1. 修复 F-01：统一 `workspace`/`solution` 种子，或让验收器完全依据公开 `/api/meta` 构造测试；随后重新核对所有硬编码取件员/载重断言。
2. 对 F-02/F-03：把响应字段、成功状态码、错误码优先级、HTML 标签和文案要求写入 TASK，或把验收器改为只断言公开契约。
3. 对 F-04：消除 API-13→API-12、API-21→`v2` 等用例间依赖，或明确文档只允许全量固定顺序并接受局部运行失败；移除 UI 固定等待。
4. 对 F-05/F-06：在目标环境重跑缺陷副本到 `faults.json` 顶层 `ok:true`；把 alt 改为真正使用公开种子的替代实现；补测或披露配额、班次、幂等冲突、数据库审计触发器和精确错误码。
5. 修复后用更新后的报告重新复核并在本文件追加修订记录；在此之前，`faults.json` 的 `ok:false` 和本记录中的 P0/P1 作为遗留项保留。

补充说明：若验收口径只问“验收器是否黑盒、是否覆盖主要功能与回归”，该部分基本成立；但本单 AC3 要求的是完整题包的一致性复核，P0-01 使签名不成立。

## 第一轮签署（历史）

- 签署时间：2026-12-29T03:59:24+08:00
- 角色代号：`kit-reviewer`（独立上下文子代理 `delivery-19214/kit-reviewer`；非外部人类工程师签核）

---

## 修订复核记录（第二轮）

### 复核范围与方法更新

- 时间：2026-12-29T04:56:02+08:00；角色仍为独立上下文子代理 `delivery-19214/kit-reviewer`，非外部人类工程师签核。
- 只读重新核对：当前 `TASK.md`（含新增 §3.1 与 §4 文案约定）、`grader/` 全部源码、`grader/README.md`、`grader/RUBRIC.md`、`variants/alt/README.md`、当前 `workspace`/`solution` 种子数据及最终 `reports/verify.json`、`replay.json`、`faults.json`、`kit.json`、`origin.json`。本轮未重新运行构建或测试，未读取或写入运行时数据库。
- 种子一致性：`workspace/src/lib/seed.ts` 与 `solution/src/lib/seed.ts` 的 SHA-256 相同（均以 `DB4BDD3C…` 开头）；P02=S1 东线 25kg、P03=S1 西线 20kg、P04=S2 东线 30kg，P03/P04 用户站点分别为 S1/S2。
- 最终报告（均为既有报告，由本复核只读核对）：`verify.json` generatedAt `2026-12-28T20:38:46.888Z`、`ok:true`，solution 29/29 exit 0、workspace 6/29 exit 1 且 expectationsMet true；`replay.json` generatedAt `2026-12-28T20:47:28.169Z`、`ok:true`，两次 digest 均为 `99eacc37…`；`faults.json` generatedAt `2026-12-28T20:47:30.020Z`、`ok:true`，10/10 缺陷副本 `buildExit=0`、`vitestExit=1`、`matchedExpectation=true`，`alt` 29/29；`kit.json` 与 `origin.json` 均 `ok:true`。
- 复核器黑盒性维持：仍只使用公开 HTTP、合成 Cookie、合成图片、Playwright DOM；未见 import 被测源码或读取数据库。

### 原发现处理状态（第二轮）

| 编号 | 第二轮状态 | 复核证据 |
| --- | --- | --- |
| F-01 | 已修复 | 两份种子 SHA-256 相同；工作区/参考解 P02/P03/P04 班次与归属一致；`verify.json` 参考解 29/29、初始工程 6/29（预期）。 |
| F-02 | 已修复（主体）；残留 R2-01 | `TASK.md` §3.1 已写入成功状态码、主要响应字段、`VALIDATION`、发分校验顺序、`GET /api/points` 忽略 userId、审计 action/result 命名；验收器相应断言已对齐。仅余 R2-01 两个错误码。 |
| F-03 | 已修复（标签/文案）；残留 R2-02 | `ui.test.mjs:70-72,116` 已不再要求 `<article>`；`:171-179` 不再要求 `<table>`；报错断言改为非空并核对未创建；`TASK.md:98` 已约定状态/成色/成功提示文案；UI-04/05 只断言已约定文案。UI-05 的内部请求假设见 R2-02。 |
| F-04 | 已修复/已披露 | `02-core.test.mjs:325-392` API-13 已自建全部数据（不再依赖 API-12）；`03-advanced.test.mjs:247-249` 从当前元数据推导下一版本；`helpers.mjs:45-50` 统一从 `meta.slots[2]` 顺延；`ui.test.mjs:171-179` 已无 `waitForTimeout`；`README.md:49` 明确共享单实例/全量串行边界。 |
| F-05 | 已修复/已披露 | `faults.json` 顶层 `ok:true`、10/10 副本实际执行且命中预期、alt 29/29；`grader/README.md:54`、`grader/RUBRIC.md` 与 `variants/alt/README.md` 已如实披露 alt 为参考解局部替代实现（30/34 源文件相同、使用公开种子数据）。 |
| F-06 | 已修复/已披露 | `02-core.test.mjs:307-308` 已补 `IDEMPOTENCY_CONFLICT`；`:87-90` 已补 WebP/64×64；精确码断言已补 `ITEM_NOT_SUBMITTED`、`ITEM_LOCKED`、`APPOINTMENT_LOCKED`、`NOT_PARTNER`、`NOT_EXCHANGE_ITEM`、`ADJUSTMENT_CLOSED`、`ROLE_INVALID`；`README.md:36-37,48-50` 与 `RUBRIC.md:15` 已改写覆盖/未覆盖说明，明确 `RECEIVER_QUOTA_FULL`、`PICKER_NOT_ON_SHIFT`、数据库审计触发器、5MB/6000 边界、72h 重复签收边界未单测。 |
| F-07 | 已修复/已披露 | `03-advanced.test.mjs:45` 已断言 `repeated:true`；`:78` 已断言 `NOT_EXCHANGE_ITEM`；`README.md:47-48` 已披露 72h 与照片边界缺口。 |
| F-08 | 已修复/已披露 | `grader/README.md:43-54` 已补齐设计边界与未覆盖项；`variants/alt/README.md:14-18` 已补充局部替代实现说明。 |

### 第二轮遗留发现

#### R2-01（P1）两个精确错误码仍未写入 TASK

- **问题/证据**：
  - `grader/02-core.test.mjs:175` 对未受理物品预约断言 `409 ITEM_NOT_ACCEPTED`，但 `TASK.md:33` 只说明未受理不能预约并给出 `SLOT_INVALID`/`BUILDING_INVALID` 等时间/楼牌错误码，`TASK.md` 全文未出现 `ITEM_NOT_ACCEPTED`，§3.1 也未补充。
  - `grader/02-core.test.mjs:365` 对重复确认交接断言 `409 TASK_STATE`，但 `TASK.md:39` 只规定重复确认返回 409，`TASK.md` 全文未出现 `TASK_STATE`，§3.1 也未补充。
  - 影响：使用其它合理 409 错误码（如 `ITEM_STATE`）的正确实现会在 API-09（`RUBRIC.md:16` 的关键必过项）和 API-13 失败；`alt` 与参考解共享领域逻辑，不能暴露该假设。
- **期望**：在 `TASK.md` §3.1 明确这两个错误码（或把对应断言放宽为仅验证 409 及状态不变），并重新对照验收器全部精确码；这属于等价实现兼容性的 P1，不影响当前参考解/alt 的通过结果。
- **处理状态**：已修复（第三轮复核）。

#### R2-02（P1）UI-05 仍依赖未公开的浏览器请求与 testid 命名空间

- **问题/证据**：`grader/ui.test.mjs:171-179` 先通过 `waitForResponse` 等待浏览器发起 `GET /api/tasks` 且状态 200，并且通过 `[data-testid^="task-"]` 排除 `task-status-*` 后统计行数等于接口返回条数。`TASK.md:104` 只约定行 `task-<id>`、状态 `task-status-<id>` 和按钮 testid，并未要求 `/tasks` 页面必须由浏览器请求 `/api/tasks`，也未禁止页面存在 `task-list`、`task-empty`、`task-count` 等其它 `task-*` testid。
  - 影响：一个完全符合 TASK §4 的 Server Component 页面若在服务端读取数据而不发起浏览器 `/api/tasks` 请求，会在 20 秒等待后失败；包含 `data-testid="task-list"` 容器的正确实现也会因行数被多计而失败。
- **期望**：在 `TASK.md` §4 增加公开的 `/tasks` 就绪/容器 testid，或以页面公开可见状态断言 P02 看不到该任务；若坚持要求浏览器请求 `/api/tasks`，则应在 TASK 中明示。验收器统计行时应只认明确约定的 `task-<id>` 元素，不把任意 `task-*` 前缀都当行。
- **处理状态**：已修复（第三轮复核）。

### 第二轮结论（历史，已被第三轮结论取代）

**AC3：满足（有保留）。** 本单复核记录已更新；验收器的黑盒性成立，29 个用例覆盖回归、核心功能、正确性、并发与 UI 交互，且有初始工程失败基线、10 个缺陷副本与局部替代实现 alt 的最终证据。首轮 P0 种子矛盾已消除；当前最终报告全部 `ok:true`，参考解 29/29、初始工程 6/29（预期），重放摘要一致，10/10 缺陷副本命中，alt 29/29。首轮 F-01～F-08 均已有对应修复或如实披露。

**遗留：P0=0、P1=2（R2-01、R2-02）、P2=0（本轮未新增 P2）。** 两项 P1 不再影响当前参考解、初始工程或 alt 的报告结果，但仍影响 AC4 “不同正确实现均通过”的严格成立：未公开的 `ITEM_NOT_ACCEPTED`/`TASK_STATE` 错误码可能误伤合法实现，UI-05 的浏览器请求/`task-*` 计数假设可能误伤服务端渲染或带容器 testid 的合法实现。建议在交付前把这两个错误码写入 TASK §3.1，并把 UI-05 改为只依赖公开 UI 契约（或在 TASK §4 公开该请求/容器约定）。若交付门禁要求 P0/P1 清零，则这两项修复前不应提交；若仅按 AC3 的验收器独立设计、覆盖与复合成效口径，本轮可签“满足（有保留）”。

补充：本轮没有把“未运行测试”表述为“测试通过”；所有 29/29、10/10、6/29 与 digest 均来自既有最终报告，复核人只读核对，未自行执行。

### 第二轮签署（历史）

- 签署时间：2026-12-29T04:56:02+08:00
- 角色代号：`kit-reviewer`（独立上下文子代理 `delivery-19214/kit-reviewer`；非外部人类工程师签核）

---

## 修订复核记录（第三轮）

### 复核范围与方法

- 时间：2026-12-29T05:16:13+08:00；角色仍为独立上下文子代理 `delivery-19214/kit-reviewer`，非外部人类工程师签核。
- 只读核对当前 `TASK.md` §3.1 状态类错误码条目、`grader/ui.test.mjs` 重写后的 UI-05，以及刷新后的最终 `reports/verify.json`、`reports/faults.json`、`reports/replay.json`、`reports/kit.json`、`reports/origin.json`。本轮未重新运行构建或测试，未读取或写入运行时数据库。
- 报告刷新等待：初查时 `verify.json` 尚未落盘，等待至 `verify.json` mtime `2026-12-29 05:15:18` 后复核；`faults.json` 已刷新为 `2026-12-29 05:05:37`。

### R2-01 复核结果：已修复

- `TASK.md:84` 新增“状态类错误码”条目，明确未受理物品预约返回 409 `ITEM_NOT_ACCEPTED`，重复确认交接或任务状态不允许的操作返回 409 `TASK_STATE`，并补充 `APPOINTMENT_STATE` 等状态冲突码。
- 我以脚本提取 `02-core.test.mjs` 与 `03-advanced.test.mjs` 中全部 `assertError` 与 `.error.code` 精确断言，共 45 个错误码（含 `VALIDATION`）；逐一在 `TASK.md` 检索，结果为 `missing=NONE`。R2-01 的两个缺失码（`ITEM_NOT_ACCEPTED`、`TASK_STATE`）均已出现，API-09 关键必过项与 API-13 的精确码断言现在有题面依据。

### R2-02 复核结果：已修复

- `grader/ui.test.mjs:169-186` 已为 `U-P02` 另建独立任务（居民 `U-R07`、`slotAt(meta,2,21)`、`U-P02`），在 U-P02 浏览器打开 `/tasks` 后只等待公开约定的行 `task-<task2Id>` 出现，并断言 `task-<P01 taskId>` 行数为 0。
- 新实现不再等待浏览器 `GET /api/tasks`，不再统计 `[data-testid^="task-"]` 前缀，因此兼容服务端渲染的 Server Component 与任意容器 testid；等待条件仍是 TASK §4 已约定的任务行 testid。R2-02 已消除。

### 第三轮最终报告核对

| 报告 | 时间/状态 | 结果 |
| --- | --- | --- |
| `reports/verify.json` | generatedAt `2026-12-28T21:15:18.865Z`，`ok:true` | `solution` 29/29、`vitestExit=0`；`workspace` 6/29、`vitestExit=1`、`expectationsMet=true`；旧基线均 exit 0；新的 UI-05 通过。 |
| `reports/faults.json` | generatedAt `2026-12-28T21:05:37.922Z`，`ok:true` | 10/10 缺陷副本均 `buildExit=0`、`vitestExit=1`、`matchedExpectation=true`；`alt` 29/29、`ok:true`，新 UI-05 为 `passed`。 |
| `reports/replay.json` | generatedAt `2026-12-28T20:47:28.169Z`，`ok:true` | 两次 digest 均为 `99eacc37…`，`digestsEqual=true`。 |
| `reports/kit.json` / `reports/origin.json` | 均 `ok:true` | 四件套/用例/缺陷清单与来源许可检查通过。 |

### 第三轮结论

**AC3：完全满足（无保留）。** 验收器黑盒性成立，29 个用例覆盖旧功能回归、核心功能、正确性、并发、权限与 UI 交互；初始工程按预期失败（6/29），参考解与局部替代实现均通过（29/29），10/10 缺陷副本均在预期用例上失败（`faults.json` 最终 `ok:true`），重放摘要一致。首轮 F-01～F-08 与第二轮 R2-01/R2-02 全部闭环。

**遗留：P0=0、P1=0、P2=0。** 未发现新的未公开错误码、未公开 UI 结构或顺序依赖。README/RUBRIC 明确披露的未覆盖项（`RECEIVER_QUOTA_FULL`、`PICKER_NOT_ON_SHIFT`、数据库审计触发器、5MB/6000 与 72h 重复签收边界）属于已披露的设计边界，不是未闭环缺陷；`alt` 为局部替代实现、非任意架构证明，亦已如实披露。

本记录复核确认：`grader/REVIEW.md` 全文不含 Windows 绝对路径，不含 Bearer/Authorization、密码、API key 等平台凭据模式；所有通过数据均来自既有最终报告，未表述为本复核自行运行测试所得。

### 签署（第三轮）

- 签署时间：2026-12-29T05:16:13+08:00
- 角色代号：`kit-reviewer`（独立上下文子代理 `delivery-19214/kit-reviewer`；非外部人类工程师签核）