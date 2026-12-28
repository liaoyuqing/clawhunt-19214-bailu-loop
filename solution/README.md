# 白鹭 · 社区旧物循环站（参考解工程）

本目录是《白鹭》Next.js 全栈功能开发题包的**参考解**：Next.js 15 App Router + React 19 + TypeScript + Node 22 内置 SQLite（`node:sqlite`）+ sharp 图片处理。全部人物、站点、物品与流水均为原创虚构合成数据。

## 运行

```text
npm ci
npm run build
npm test          # 旧功能基线自检，需先 build
npm start         # 默认监听本机 3000 端口，可用 PORT 指定
```

数据目录默认 `./data`（可用 `BAILU_DATA_DIR` 覆盖）；首次请求自动建库、建表并写入确定性种子（3 站点、6 类别、39 个合成身份、3 家接收方、58 件历史物品，其中 48 件带接收流转）。删除数据目录即可重置。会话 Cookie 为本地 HMAC 签名，密钥可用 `BAILU_SESSION_SECRET` 覆盖；默认值仅用于合成演练。

## 入口

- 登录页：`/login`，选择任意合成身份，无密码、不接真实账号。
- 页面：`/` 工作台、`/items` 物品列表与登记、`/items/[id]` 详情与受理/匹配/签收/发分/争议、`/appointments` 预约与派单、`/tasks` 取件任务、`/exchanges` 置换、`/points` 积分、`/disputes` 争议、`/audit` 审计、`/admin` 主管管理、`/receivers` 接收方名录。
- 接口全部经 `src/app/api/[...path]/route.ts` 这一 Route Handler 分发；登录使用 Server Action（`src/app/login/actions.ts`）。

## 代码结构

```text
src/lib/schema.ts        SQLite 表结构与只追加审计触发器
src/lib/seed.ts          确定性种子与公开积分规则 v1
src/lib/db.ts            数据库连接与首次种子
src/lib/auth.ts          HMAC 会话 Cookie
src/lib/photos.ts        照片签名/解码/尺寸/体积校验与脱敏转码
src/lib/rules.ts         积分公式与规则版本
src/lib/domain/items.ts       登记、修改、受理快照、拒收、修订单、照片
src/lib/domain/pickup.ts      预约、改约、取消、派单、任务、核对、交接、退件
src/lib/domain/flow.ts        匹配、交运、签收、验收发分、置换成交
src/lib/domain/points.ts      积分账户、调整单双人复核、规则版本
src/lib/domain/disputes.ts    72 小时争议、回避与裁定、退回与冲正
src/app/api/[...path]/route.ts 统一 API 路由、事务与请求号幂等
```

## 环境要求

Node.js 22.x（需内置 `node:sqlite`）、可写的数据目录与回环端口。运行时不访问外网、不需要数据库服务、管理员权限或真实凭据。首次安装依赖需可访问 npm 源；Playwright 浏览器仅在仓库根目录的 verifier 中使用。
