# 白鹭 · 社区旧物循环站：Next.js 全栈功能开发题

> 本题目为原创虚构的社区旧物置换与公益捐赠登记台。全部人物、站点、楼牌、物品、照片与流水均为合成数据，不指向任何真实社区、机构、居民或生产系统。工程位于初始工程 `workspace/`；参考解与独立验收器在题包其他目录中，作答时不要读取它们。

## 1. 背景

「白鹭」是三个虚构社区站点共用的旧物循环登记台：居民登记家中旧物（公益捐赠或旧物置换），站点受理验收后，居民预约取件；调度员按取件员班次、路线与载重派单；取件员到场核对并与居民双方确认后生成交接快照；登记员按接收方类别、缺口与余量匹配唯一去向；接收方签收入库后由登记员验收入账社区积分；签收后 72 小时内可发起一次争议，由主管回避裁定；退回或撤回发放以追加冲正处理。

初始工程（`workspace/`）已经可以独立启动，保留以下**旧功能**，必须回归通过：

- 合成身份登录（`/login`）与 HMAC 会话 Cookie；
- 站点、旧物类别、取件时段表、接收方名录（含配额与已用）、公开积分规则；
- 居民登记本人旧物（基本字段校验）、按角色范围列出物品、按类别筛选、查看详情；
- 积分只读页（本人余额、流水、规则版本）；
- 主管可读的基础审计。

**待补齐**：照片流水线；受理快照与追加减修订单；预约、改约、取消与运力派单；取件任务核对与交接快照、调度退件；接收方匹配、交运与签收；置换邀约与并发锁定成交；积分发放入账、冲正、双人复核调整与规则版本；争议发起、回避裁定、退回逆向交接；角色管理与完整越权审计。

技术栈：Next.js 15 App Router、React 19、TypeScript、Node 22 内置 SQLite（`node:sqlite`）、sharp；已有统一 Route Handler 与登录 Server Action。数据目录由环境变量 `BAILU_DATA_DIR` 控制（默认 `./data`），首次访问自动建库并写入确定性种子。

## 2. 三轮社区反馈

### 第一轮：登记与受理

1. 居民只能登记目录内六类旧物：书籍、衣物、家居小件、玩具、数码配件、运动器材。**食品、药品、处方、打火机、酒精、危险品、身份证、银行卡、手机号、护照、开封**等字样出现在名称或说明中时整单拒收（422 `ITEM_FORBIDDEN`）。数量为 1–20 的整数，成色为 `NEW / GOOD / FAIR`，意向为 `DONATE / EXCHANGE`。未知类别 422 `CATEGORY_NOT_ALLOWED`；仅居民可登记。
2. 每件至多 3 张照片。服务端按文件签名（JPEG / PNG / WebP）、可解码性、尺寸（64×64 至 6000×6000）与体积（≤5MB）校验；重新编码为 WebP 时剥离定位、方向等全部元数据，保存主图（≤1600×1600）与缩略图（≤320×320）。失败码：422 `PHOTO_TYPE`（签名或解码）、422 `PHOTO_DIMENSIONS`、413 `PHOTO_TOO_LARGE`、422 `PHOTO_LIMIT`（超过 3 张）。只有登记居民本人、且登记仍为待受理（`SUBMITTED`）时可上传。
3. 居民只可修改本人且仍为 `SUBMITTED` 的登记（PATCH），受理后修改返回 409 `ITEM_LOCKED`；他人或登记员修改返回 403。
4. 登记员只受理本站点 `SUBMITTED` 登记：受理时把字段与照片编号写入不可变快照（`item_snapshots`），状态变为 `ACCEPTED`；重复受理或对非待受理登记受理返回 409 `ITEM_NOT_SUBMITTED`。拒收须填写 2–300 字原因，状态变为 `REJECTED`。
5. 受理后登记员只能**追加**修订单（`amendments`），可修订数量、成色或说明，不得改动原登记或快照；居民与跨站登记员追加修订单返回 403，未受理登记追加返回 409 `AMENDMENT_NOT_ALLOWED`。

### 第二轮：取件、去向与置换

1. 预约：居民为本人已受理（`ACCEPTED`）且尚无生效预约的物品预约取件。时段以带东八区偏移的 ISO 时间表示（如 `2026-12-30T09:00:00+08:00`），30 分钟对齐、同一天内、时长固定 30 分钟、位于北京时间 08:00–20:00 且尚未开始，否则 422 `SLOT_INVALID`；楼牌须属于物品所在站点（422 `BUILDING_INVALID`）。所有站点使用虚构楼牌，不采集真实门牌与电话。预约初始状态 `PENDING_CONFIRM`，登记员确认后为 `CONFIRMED`。
2. 时段为半开区间 [开始, 结束)：同一居民在同一站点已有生效预约（`PENDING_CONFIRM/CONFIRMED/ASSIGNED`）与新的时段重叠时返回 409 `SLOT_CONFLICT`，恰好首尾相接不算重叠；同一物品已有生效预约时返回 409 `ITEM_ALREADY_BOOKED`。未确认或已确认且未派单的预约可改约（PATCH，同样做冲突校验并排除自身），改约不改变状态；已派单不可改约（409 `APPOINTMENT_LOCKED`）。
3. 出发前居民可取消预约：`PENDING_CONFIRM/CONFIRMED` 直接取消；已派单但取件员尚未出发时，取消预约并同时取消任务；任务已出发后居民取消返回 409 `ALREADY_DEPARTED`，只能由调度员登记退件。取消后物品仍为 `ACCEPTED`，可重新预约。
4. 调度员只为本站点 `CONFIRMED` 预约派单。取件员须为本站点在职 `picker`（否则 422 `PICKER_INVALID` 或 409 `PICKER_WRONG_SITE`），其班次覆盖该时段的星期与起止时间（否则 409 `PICKER_NOT_ON_SHIFT`），班次路线与楼牌路线一致（否则 409 `ROUTE_MISMATCH`），物品估算重量（类别单件重量 × 数量）不超过车辆载重（否则 409 `CAPACITY_EXCEEDED`），且该取件员没有时段重叠的 `ASSIGNED/DEPARTED` 任务（否则 409 `PICKER_BUSY`）。散发成后创建唯一任务，预约变为 `ASSIGNED` 并记录 `pickerId/taskId`。
5. 并发派单只能一人成功：两个派单同时到达时恰好一个 201、另一个 409 `ALREADY_DISPATCHED`，同一预约只产生一个任务，预约记录的取件员与任务一致。同一取件员重复派单不新增任务：带同一 `requestId` 返回原结果，不带或换 `requestId` 返回 200 及原任务并标记 `repeated: true`；已派给其他取件员返回 409 `ALREADY_DISPATCHED`。
6. 取件员只见本人任务（`GET /api/tasks` 只返回 `picker_id` 为本人的任务）；登记员、居民不能列出任务；其他角色只能办理本人任务，越权办理返回 403。调度员看本站点任务，主管看全部。
7. 取件任务状态：`ASSIGNED → DEPARTED → COMPLETED`，或调度退件 `RETURNED` / 出发前随预约取消 `CANCELLED`。取件员本人登记出发（`DEPARTED`），到达后提交核对：核对数量（0–20 整数）、成色、异常说明；核对数量与登记数量不一致时异常说明必填（否则 422 `ANOMALY_NOTE_REQUIRED`）。居民本人确认交接：必须已有核对，双方确认在同一事务中生成交接快照（含核对、登记快照、取件员、居民与确认时间），任务变为 `COMPLETED`，物品变为 `PENDING_MATCH`，预约变为 `COMPLETED`；重复确认返回 409。
8. 调度员可在取件员出发后登记退件（原因必填）：任务变为 `RETURNED`，预约变为 `CANCELLED`，物品保持 `ACCEPTED` 可重新预约；未出发时登记退件返回 409 `NOT_DEPARTED`；非调度员或跨站调度员返回 403。
9. 接收方匹配：登记员、调度员或主管为本站点（主管不限站点）`PENDING_MATCH` 且意向为 `DONATE` 的物品匹配唯一接收方。接收方类别须包含物品类别（否则 409 `RECEIVER_CATEGORY`），有效配额按该接收方名下 `MATCHED/IN_TRANSIT/RECEIVED/DISPUTED` 物品计数，超过则 409 `RECEIVER_QUOTA_FULL`；未知接收方 422 `RECEIVER_INVALID`。成功后物品变为 `MATCHED`，写入唯一匹配记录；重复匹配、对已匹配或已锁定物品再次匹配返回 409 `ITEM_NOT_MATCHABLE`；置换意向物品匹配返回 409 `NOT_DONATE_ITEM`。居民与跨站操作返回 403。
10. 状态只沿 `PENDING_MATCH → MATCHED → IN_TRANSIT → RECEIVED` 推进（交接完成前为 `ACCEPTED`）。登记员/调度员/主管可把本站点 `MATCHED` 物品登记交运（`IN_TRANSIT`）；接收方账号只能确认**本机构** `IN_TRANSIT` 物品签收（`RECEIVED`，记录签收时间），其他机构、居民操作返回 403。接收方不能修改数量或静默退回（PATCH 物品返回 403；不存在静默退回接口）。居民只看到脱敏去向（接收方编号）与签收时间。
11. 置换：两件 `PENDING_MATCH` 且意向为 `EXCHANGE`、分属不同居民的物品可发起置换邀约（发起人须为其中一件的居民本人）。只有被邀约居民（`partnerId`）能确认成交，发起人本人或第三人确认返回 403 `NOT_PARTNER`。确认时在同一事务内锁定两件物品并成交（状态 `EXCHANGED`，建立唯一成交单与两件物品的锁定记录），同时按规则为双方发分；已匹配、已成交或被其他成交锁定的物品不能再次置换（409 `ITEM_NOT_LOCKABLE`），`NOT_EXCHANGE_ITEM` 用于非置换意向物品。同一邀约重复确认（同一或不同请求号）只返回原成交单并标记 `repeated: true`，不再发分；同一物品同时向两人发出邀约并并发确认时，恰好一个成功成交、另一个返回 409。

### 第三轮：积分、争议与权限

1. 验收发分：登记员（仅本站点）对 `RECEIVED` 且无未决争议的物品执行验收发分。规则存于 `point_rules`，版本号形如 `v1`、`v2` 随新版本发布递增；当前公开规则 v1 公式为 `floor(categoryBase × qty × conditionFactor / 100)`，基分：books 10、clothing 6、home 8、toys 5、digital 12、sports 9；成色系数：NEW 150、GOOD 100、FAIR 60。发分写入一条 `EARN` 流水（含规则版本、操作者、请求号）并同事务更新余额；流水以物品为唯一范围只能有一条 `EARN`：已有入账再发返回 409 `ALREADY_AWARDED`；同一 `requestId` 重放返回原结果且不重复入账；对未签收物品发分返回 409 `ITEM_NOT_RECEIVED`，争议未决期间返回 409 `DISPUTE_PENDING`。置换成交时按同一规则为双方各发一条 `EARN`。主管与居民不能发分。
2. 积分不具现金价值，不可转账、提现或兑换货币（不存在相应接口），居民只见本人余额与流水，任何查询参数不能越权读取他人流水。登记员不能调整积分。主管调整须填写原因（4–200 字）与分值（非零整数，绝对值 ≤5000），生成 `PENDING` 调整单，须由**另一名**主管复核：申请者本人复核返回 403 `SELF_REVIEW_FORBIDDEN`；通过时同事务写入 `ADJUST` 流水并入账；同样内容重复复核返回 409 `ADJUSTMENT_CLOSED` 且不重复入账；驳回不写流水。
3. 退回、争议撤回或撤销登记只追加冲正（`REVERSAL`，负值），不改旧明细；每件物品最多一条冲正（唯一约束）。物品已入账后发生退回或撤回发放时同事务追加冲正；未入账则无流水。
4. 争议：签收后 72 小时内（以上一次 `receivedAt` 为准），登记居民本人或匹配给该件的接收方机构账号可对 `RECEIVED` 物品发起一次争议，填写不少于 4 个字的原因（无原因返回 422 `EVIDENCE_REQUIRED`）并可附至多 3 张补充照片（复用照片校验，伪装图片 422 且不改变任何状态）。未签收、其他物品状态返回 409 `DISPUTE_NOT_AVAILABLE`；超过 72 小时返回 409 `DISPUTE_WINDOW_EXPIRED`；每件物品只能有一次争议（含已裁定），重复返回 409 `ALREADY_DISPUTED`；无关居民返回 403。争议创建后物品变为 `DISPUTED`，暂停匹配与积分入账。
5. 主管裁定：只有主管可裁定 `OPEN` 争议，说明必填，结果三选一：`UPHOLD` 维持原签收与积分（物品回到 `RECEIVED`）；`RETURN` 退回居民（生成一次逆向交接记录、物品变为 `AWAITING_REINSPECTION` 且退回次数加 1，若已入账则追加一次冲正）；`REVOKE` 撤回发放（追加一次冲正，物品仍为 `RECEIVED`）。**回避**：如果该主管在本件物品的成功审计中曾是任何经手动作的操作者（受理、拒收、修订单、匹配、交运、签收、发分、预约、派单、任务、置换或发起争议），则裁定返回 403 `RECUSAL_REQUIRED`，须由另一名未经手的主管裁定；已裁定的争议再次裁定返回 409 `DISPUTE_CLOSED`。
6. 退回后物品回到退回待验收，不再自动匹配、不得再次发分；退回产生的逆向交接只生成一次。
7. 角色权限：`resident / registrar / dispatcher / picker / receiver / supervisor`。每个动作都在服务端核对角色、归属、时段与单据关系；隐藏按钮不算授权。主管可查看用户名录并变更角色（即时生效）；其他角色变更返回 403，非法角色 422 `ROLE_INVALID`。主管可发布新积分规则版本（`POST /api/rules`，可改类别基分或成色系数；负数等非法值 422 `RULE_INVALID`），新发分使用当时生效版本并记录版本号，旧流水保留原版本号；居民等非主管发布返回 403。
8. 只追加审计：登记、锁定、派单、入账、冲正、裁定、角色变更等动作与结果同事务写入 `audit`；字段含操作者、角色、动作、对象、必要前后值、请求号与服务端时间。被拒的越权与校验失败尝试也要记录（结果 `DENIED_*` 或 `REJECTED`）。审计只能追加：不提供审计修改或删除接口（PATCH/DELETE /api/audit/:id 返回 404/405），数据库层以触发器拒绝对 audit 的 UPDATE/DELETE；仅主管可读审计，匿名 401、其他角色 403（该越权尝试本身也入审计）。

## 3. 接口约定

- 所有接口位于 `/api/*`，由 `src/app/api/[...path]/route.ts` 统一分发；成功响应为 HTTP 2xx 且 JSON 含 `ok: true` 与数据字段；错误响应为 `{ "ok": false, "error": { "code": "...", "message": "..." } }`，状态码 401/403/404/409/413/422/500。
- 需要 `requestId` 的重放保护入口：`POST /api/items/:id/accept|reject|amendments|appointments|match|transit|receive|award|disputes|photos`、`POST /api/appointments/:id/confirm|cancel|dispatch`、`PATCH /api/appointments/:id`、`POST /api/tasks/:id/depart|check|confirm|return`、`POST /api/exchanges`、`POST /api/exchanges/:id/confirm`、`POST /api/points/adjustments`、`POST /api/points/adjustments/:id/review`、`POST /api/disputes/:id/rule`、`POST /api/rules`、`POST /api/users/:id/role`。同一用户、同一入口、同一 `requestId` 且请求内容相同时返回首次结果（不重复执行）；内容不同返回 409 `IDEMPOTENCY_CONFLICT`。
- 会话：`POST /api/session {userId}` 设置 HMAC 签名 Cookie `bailu_uid`（HttpOnly，12 小时）；`DELETE /api/session` 退出；`GET /api/session` 返回 `{user}` 或 `{user:null}`。无效 Cookie 视为未登录。

| 方法与路径 | 允许角色 | 说明 |
| --- | --- | --- |
| GET /api/meta、/api/receivers（需登录）、/api/rules（需登录） | 公开 / 登录用户 | 站点、类别、楼牌、接收方（含 `used/remaining`）、取件员班次、未来三天时段（`slots[date].slots[].start/end`）、生效规则、禁收词、72 小时时限 |
| GET/POST /api/items；GET/PATCH /api/items/:id | 见各轮规则 | 列表按角色范围（居民本人、登记员/调度员本站点、接收方本机构、主管全部、取件员 403）；类别筛选 `?category=` |
| POST /api/items/:id/accept、reject、amendments | 本站点登记员 | 受理快照、拒收、追加修订单 |
| POST /api/items/:id/photos；GET /api/photos/:id?variant=thumb\|main | 登记居民本人 / 登录用户 | multipart 字段 `photos`（可多文件）；`requestId` 可作表单字段 |
| POST /api/items/:id/appointments；PATCH /api/appointments/:id；POST /api/appointments/:id/cancel | 登记居民本人 | 预约、改约、取消 |
| POST /api/appointments/:id/confirm | 本站点登记员 | 站点确认预约 |
| POST /api/appointments/:id/dispatch | 本站点调度员 | 派单 `{pickerId, requestId}` |
| GET /api/appointments；GET /api/tasks | 见各轮规则 | 预约与任务列表（按角色/站点收敛） |
| POST /api/tasks/:id/depart、check、confirm、return | 取件员本人 / 居民本人 / 本站点调度员 | 出发 `{}`；核对 `{checkedQty, checkedCondition, anomalyNote}`；居民确认交接 `{}`；调度退件 `{reason}` |
| POST /api/items/:id/match `{receiverId}`、/transit、/receive | 本站点登记员/调度员/主管（主管不限站）；签收仅匹配机构接收方 | 去向流转 |
| POST /api/items/:id/award | 本站点登记员 | 验收发分 |
| GET/POST /api/exchanges；POST /api/exchanges/:id/confirm；GET /api/exchanges/candidates | 居民本人 / 主管可列全部邀约 | 置换邀约、成交、候选物品 |
| GET /api/points；GET /api/points/adjustments；POST /api/points/adjustments；POST /api/points/adjustments/:id/review `{approve}` | 所有登录用户（本人）/ 主管 | 积分总览、调整单双人复核；无转账/提现接口 |
| POST /api/items/:id/disputes（multipart：`reason` + `photos`）；GET /api/disputes、/api/disputes/:id；POST /api/disputes/:id/rule `{outcome, note}` | 居民本人或匹配接收方 / 主管裁定 | 争议与裁定 |
| GET /api/audit?limit=&itemId= | 主管 | 只追加审计，默认最近 200 条，上限 500 |
| GET /api/users；POST /api/users/:id/role `{role}`；POST /api/rules | 主管 | 角色与规则版本管理 |

### 3.1 成功状态码、响应字段与错误码细则

- 成功状态码：以下创建类成功返回 **201**：`POST /api/items`、`POST /api/items/:id/photos`、`POST /api/items/:id/amendments`、`POST /api/items/:id/appointments`、`POST /api/appointments/:id/dispatch`、`POST /api/items/:id/award`、`POST /api/exchanges`、`POST /api/exchanges/:id/confirm`、`POST /api/points/adjustments`、`POST /api/rules`、`POST /api/items/:id/disputes`；同一 `requestId` 重放时返回首次记录的状态码与响应体。其余成功写入（受理、拒收、确认/取消/改约预约、交运、签收、任务 depart/check/confirm/return、争议裁定、调整单复核、角色变更、物品 PATCH、会话 POST）返回 **200**。
- 状态类错误码：未受理（`SUBMITTED` 之外）物品预约返回 409 `ITEM_NOT_ACCEPTED`；重复确认交接或任务当前状态不允许的操作返回 409 `TASK_STATE`；预约状态冲突（重复确认/取消等）返回 409 `APPOINTMENT_STATE`；其余状态/业务冲突的错误码见各轮规则（如 `ITEM_STATE / ITEM_NOT_MATCHABLE / ITEM_NOT_LOCKABLE / ALREADY_*`）。
- 字段校验类错误统一返回 422 `VALIDATION`（题面另有明确错误码的除外：`PHOTO_TYPE / PHOTO_DIMENSIONS / PHOTO_TOO_LARGE / PHOTO_LIMIT / ITEM_FORBIDDEN / CATEGORY_NOT_ALLOWED / SLOT_INVALID / BUILDING_INVALID / EVIDENCE_REQUIRED / ANOMALY_NOTE_REQUIRED / RULE_INVALID / ROLE_INVALID`）。拒收原因为空、修订单说明为空、修订单出现不允许字段（如 `title`）、核对字段非法、调整分为 0 或原因过短等均返回 422 `VALIDATION`。
- 验收发分的校验顺序：先核对角色与站点（403），再核对物品状态与争议（物品为 `DISPUTED` 或存在 OPEN 争议 → 409 `DISPUTE_PENDING`；物品非 `RECEIVED` → 409 `ITEM_NOT_RECEIVED`），最后核对是否已有 `EARN` 流水（409 `ALREADY_AWARDED`）。因此退回待验收（`AWAITING_REINSPECTION`）物品再次发分返回 `ITEM_NOT_RECEIVED`。
- `POST /api/items/:id/accept` 返回 `{item, snapshot}`，其中 `snapshot = {itemId, snapshot:{itemId, residentId, siteId, categoryId, title, qty, condition, intent, description, photos:[photoId...], acceptedBy, acceptedAt}, acceptedBy, acceptedAt}`。`POST /api/items/:id/photos` 返回 `{photos:[{id, ownerType, ownerId, mime, width, height, bytes, sha256, createdAt, mainUrl, thumbUrl}...]}`（该物品当前全部照片，上传后的主图为 WebP 且 `mime` 为 `image/webp`）。
- `POST /api/items/:id/appointments` 返回 `{appointment}`；`POST /api/appointments/:id/dispatch` 返回 `{appointment, task}`（`task.pickerId` 为派中的取件员；同取件员重复派单返回 `{appointment, task, repeated:true}`）。`POST /api/items/:id/award` 返回 `{entry:{id, userId, delta, kind:'EARN', refType:'item', refId, reason, ruleVersion, requestKey, actorId, createdAt}, balance, ruleVersion}`。`GET /api/points` 返回 `{balance, entries:[{id, userId, delta, kind, refType, refId, reason, ruleVersion, requestKey, actorId, createdAt}], rule}`，并忽略 `userId` 等查询参数，始终返回本人流水。
- 取件任务对象返回 `id, appointmentId, itemId, pickerId, siteId, status, check, handover`；`check` 为 `{checkedQty, checkedCondition, anomalyNote, checkedBy, checkedAt}` 或 null；`handover` 为 `{taskId, appointmentId, itemId, pickerId, residentId, check, registrationSnapshot, confirmedBy, confirmedAt}` 或 null。
- `POST /api/exchanges/:id/confirm` 返回 `{offer, deal:{id, offerId, createdAt, items:[{itemId, side}]}, entries}`；已成交邀约重复确认返回 200、同一 `deal.id`、原 `entries` 且带 `repeated: true`，不产生新成交与新流水。`GET /api/exchanges` 返回 `{offers}`；`GET /api/exchanges/candidates` 返回 `{candidates, mine}`。
- 物品详情中的 `reverseHandover` 形如 `{itemId, disputeId, receiverId, residentId, createdBy, createdAt, note}` 或 null。`POST /api/disputes/:id/rule` 返回 `{dispute, item, entry, outcome}`：`dispute.outcome` 与顶层 `outcome` 均为 `UPHOLD / RETURN / REVOKE`，`entry` 为本次追加的冲正流水或 null。
- `GET /api/points/adjustments` 返回 `{adjustments:[{id, requestedBy, userId, delta, reason, status, reviewedBy, reviewedAt, createdAt}]}`；复核通过返回 `{adjustment, entry, balance}`，驳回返回 `{adjustment}`。
- `GET /api/audit` 返回 `{audit:[{id, actorId, actorRole, action, objectType, objectId, itemId, before, after, requestId, result, createdAt}], total}`。`action` 取动作名（`item.create / item.update / item.accept / item.reject / item.amend / item.photo.add / item.match / item.transit / item.receive / points.award / appointment.book / appointment.confirm / appointment.reschedule / appointment.cancel / appointment.dispatch / task.depart / task.check / task.handover / task.return / exchange.propose / exchange.deal / dispute.open / dispute.rule / adjustment.request / adjustment.approve / adjustment.reject / rules.update / user.role / session.login / audit.read` 等）；被拒尝试的 `result`：401 → `DENIED_UNAUTH`、403 → `DENIED_FORBIDDEN`、404 → `DENIED_NOT_FOUND`、其余业务或校验拒绝 → `REJECTED`。

物品详情 `GET /api/items/:id` 返回：`item`、`resident`、`snapshotRow`（`{itemId, snapshot, acceptedBy, acceptedAt}` 或 null）、`amendments`、`photos`（含 `mainUrl/thumbUrl`）、`appointment`、`task`（含 `check/handover`）、`assignment`、`dispute`（含 `photos`）、`exchanges`、`points`、`reverseHandover`。

## 4. 界面契约（Playwright 使用）

显示文案约定：物品状态徽标文案为 SUBMITTED=待受理、REJECTED=已拒收、ACCEPTED=已受理·待取件、PENDING_MATCH=待匹配、MATCHED=已匹配、IN_TRANSIT=运送中、RECEIVED=已签收入库、DISPUTED=争议中、AWAITING_REINSPECTION=退回待验收、EXCHANGED=置换成交；成色文案 NEW=全新、GOOD=成色良好、FAIR=有使用痕迹；预约状态 ASSIGNED=已派单；取件任务 ASSIGNED=待出发；登记成功提示含「登记成功」字样；快照区展示受理时的成色与数量文案（追加修订单不改变快照区文案）。

- `/login`：每个合成身份一个提交按钮，`data-testid="login-<userId>"`，点击后经 Server Action 登录并跳转 `/`。
- `/items`：类别筛选 `data-testid="category-filter"`；列表容器 `data-testid="item-list"`，卡片 `data-testid="item-card-<id>"` 且带 `data-item-id` 与 `data-category`；居民登记表单 `data-testid="new-item-form"`，字段 `item-title-input / item-category-select / item-qty-input / item-condition-select / item-intent-select / item-description-input`，提交 `item-submit`；错误框 `data-testid="error-box"`（`role="alert"`），成功提示 `role="status"`。
- `/items/<id>`：标题 `item-detail-title`、状态徽标 `item-detail-status`、受理按钮 `accept-item`、快照区 `item-snapshot`、修订说明 `amendment-note-input`、修订成色 `amendment-condition-select`、提交 `amendment-submit`、修订列表 `amendment-list`、照片输入 `photo-input` 与提交 `photo-submit`、缩略图 `photo-thumb`；其他操作按钮见各角色（`reject-item / match-submit / transit-submit / award-submit / receive-submit / dispute-reason-input / dispute-photo-input / dispute-submit / book-slot-select / book-building-select / book-submit`）。
- `/appointments`：行 `appt-<id>`，状态 `appt-status-<id>`，取件员选择 `picker-select-<id>`，派单按钮 `dispatch-appt-<id>`，确认按钮 `confirm-appt-<id>`。
- `/tasks`：行 `task-<id>`，状态 `task-status-<id>`，取件员出发/核对/居民确认/调度退件按钮分别为 `depart-task-<id> / check-submit-<id> / confirm-handover-<id> / return-submit-<id>`。
- `/points`：余额 `points-balance`、规则版本 `rule-version`、流水行 `points-entry`；居民无 `adjustment-form`，主管可见 `adjustment-form`；不得出现“转账/提现”按钮。
- `/receivers`：`receiver-list` 与 `receiver-<Vxx>`；`/disputes`：`dispute-<id>`、`rule-outcome-<id>`、`rule-note-<id>`、`rule-submit-<id>`；`/audit`：`audit-row`；`/exchanges`：`offer-<id>`、`confirm-offer-<id>`；`/admin`：`role-select-<userId>`、`role-save-<userId>`、`rule-submit`。

## 5. 验收标准

1. 一道完整的「Next.js 全栈·功能开发」题：任务说明、初始 workspace、参考解、verifier 齐全。
2. 环境能独立启动并稳定复现。
3. verifier 独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互。
4. 不完整实现与规避测试不通过；不同正确实现均通过。
5. 附来源与授权说明。

## 6. 运行与自检

```text
npm ci
npm run build
npm test          # 旧功能基线自检（7 项）
npm start         # 默认监听本机 3000 端口，可用 PORT 指定；BAILU_DATA_DIR 可覆盖数据目录
```

评分使用题包根目录的独立验收器（见题包 `README.md`）：`npm run val:verify`。建议实现后逐条对照第 2、3 节与界面契约自测；不要修改 `tests/baseline.test.mjs` 之外的既有契约，不要读取题包其他目录。

## 7. 范围与约束

- 只使用合成数据：不接真实居民、电话、门牌、图床、支付、物流、募捐或生产库；不新增真实凭证或外链素材。
- 运行时不依赖外网、数据库服务或管理员权限；只使用 npm 锁定依赖与 Node 22 内置模块。
- 除上述六块功能外，旧功能与既有接口响应结构必须保持兼容。