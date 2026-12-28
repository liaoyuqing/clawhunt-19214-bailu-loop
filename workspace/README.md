# 白鹭 · 社区旧物循环站（初始工程）

Next.js 15 App Router + React 19 + TypeScript + Node 22 内置 SQLite（`node:sqlite`）+ sharp。全部人物、站点、物品与流水均为原创虚构合成数据。

## 运行

```text
npm ci
npm run build
npm test          # 旧功能基线自检，需先 build
npm start         # 默认监听本机 3000 端口，可用 PORT 指定
```

数据目录默认 `./data`（可用 `BAILU_DATA_DIR` 覆盖）；首次请求自动建库、建表并写入确定性种子（3 站点、6 类别、39 个合成身份、3 家接收方、58 件历史物品，其中 48 件带接收流转）。删除数据目录即可重置。

## 当前已有的功能（基线）

- 合成身份登录（`/login`，无密码；HMAC 会话 Cookie）。
- 元数据：站点、旧物类别、取件时段表、接收方名录（含配额与已用）、公开积分规则 v1（`GET /api/meta`、`/api/receivers`、`/api/rules`）。
- 物品：居民登记本人旧物（基本字段校验）、按角色范围列出物品、按类别筛选、查看详情（`/items`、`/api/items`、`/api/items/[id]`）。
- 积分只读：本人余额、流水与规则版本（`/points`、`/api/points`）。
- 基础审计：主管可读的只追加审计（`/audit`、`/api/audit`）。
- 旧功能基线自检：`tests/baseline.test.mjs`（7 项）。

## 尚未实现（本题目范围）

照片上传与脱敏校验；受理快照与追加修订单；取件预约、改约取消、运力派单、取件任务核对与交接快照、调度退件；接收方匹配、交运、签收；置换邀约与并发锁定成交；积分发放入账、冲正与双人复核调整、规则版本管理；争议发起与主管回避裁定、退回逆向交接；角色管理与完整越权审计。需求与接口契约见仓库根目录 `TASK.md`。

## 代码结构

```text
src/lib/schema.ts   SQLite 表结构与只追加审计触发器
src/lib/seed.ts     确定性种子与公开积分规则 v1
src/lib/db.ts       数据库连接与首次种子
src/lib/auth.ts     HMAC 会话 Cookie
src/lib/rules.ts    积分公式与规则版本
src/app/api/[...path]/route.ts  当前仅实现基线接口的统一路由
src/app/            登录、工作台、物品列表/详情、积分、接收方、审计页面
```
