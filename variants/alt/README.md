# 等价正确实现（alt）

本目录是《白鹭》题包的**第二份正确实现**，用于验收标准第 4 条「不同正确实现均通过」。

它由参考解派生，但在两处关键机制上采用不同实现，并通过同一套黑盒 verifier：

1. **幂等请求表不同**：参考解使用 `idempotency(user_id, endpoint, request_key, request_hash, status_code, response_json, created_at)`；本实现改为 `request_log(actor_id, op, req_id, body_hash, result_status, result_json, stored_at)`，列名与表结构独立，语义等价。
2. **积分余额机制不同**：参考解在同事务中维护 `point_accounts` 余额缓存；本实现删除余额账户表，余额始终由只追加 `points_ledger` 流水投影求和，发分与冲正仍只追加流水、不改旧明细。

两处改动均不改变 HTTP 契约、状态机、错误码、审计语义或界面 `data-testid`。运行方式与初始/参考工程相同（`npm ci && npm run build && npm run start`）。

`npm run val:faults` 会把本目录复制到临时目录、junction `solution/node_modules` 后构建并运行完整 verifier（API + UI），要求全部通过。

## 等价性说明（如实披露）

- 本实现与参考解共享同一套公开合成种子数据（与 `workspace/src/lib/seed.ts` 一致），仅因删除余额缓存表而调整了种子里的账户表写入；人物、班次、接收方与历史流转不变。
- 34 个 `src` 文件中 30 个与参考解逐字节相同，差异仅在 `src/app/api/[...path]/route.ts`、`src/lib/schema.ts`、`src/lib/seed.ts`、`src/lib/domain/points.ts`。
- 它验证的是 HTTP 契约对「幂等请求表结构」与「余额缓存 vs 只追加流水投影」这两种机制差异不敏感，并不证明任意从零重写或任意 DOM 结构都能通过；如需更强证据，应另写独立实现。
