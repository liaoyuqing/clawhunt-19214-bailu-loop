"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Nav, ROLE_LABEL, useMe, api } from "../components/ui";

export default function HomePage() {
  const user = useMe();
  const [meta, setMeta] = useState<any>(null);
  useEffect(() => { api("/api/meta").then(setMeta).catch(() => {}); }, []);
  const links: [string, string, string][] = [
    ["/items", "物品登记与流转", "按角色浏览、登记、受理、匹配与签收"],
    ["/receivers", "接收方名录", "三家虚构接收方的类别与余量"],
    ["/appointments", "取件预约", "预约、确认、改约、取消与派单"],
    ["/tasks", "取件任务", "到场核对、双方确认交接与退件"],
    ["/exchanges", "旧物置换", "待匹配置换物品与邀约确认"],
    ["/points", "社区积分", "余额、公开规则版本与流水"],
    ["/disputes", "争议与退回", "72 小时争议、主管裁定与冲正"],
    ["/audit", "只追加审计", "成功与被拒操作的时间线"],
  ];
  const shown = user ? links.filter(([href]) => !(href === "/audit" && user.role !== "supervisor" && user.role !== "registrar") && !(href === "/admin" && user.role !== "supervisor")) : links.slice(0, 2);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>工作台</h1>
        {user === undefined ? <p className="lead">正在确认登录状态…</p> : null}
        {user ? <p className="lead">{user.name}，你好。当前身份：{ROLE_LABEL[user.role] || user.role}。{user.role === "resident" ? "你可以登记家中旧物、预约取件、发起置换并关注积分与争议。" : "请按角色权限处理本站点单据；所有越权与校验失败的尝试都会写入审计。"}</p> : null}
        {!user && user !== undefined ? <p className="lead"><Link href="/login">前往登录</Link></p> : null}
        {meta ? (
          <div className="card">
            <strong>站点与规则</strong>
            <div className="kv" style={{ marginTop: 8 }}>
              <dt>站点</dt><dd>{meta.sites.map((s: any) => s.name).join("、")}</dd>
              <dt>旧物类别</dt><dd>{meta.categories.map((c: any) => c.name).join("、")}</dd>
              <dt>积分规则</dt><dd>版本 {meta.rule?.version}；置换与验收按公开常量发分，积分不具现金价值，不可转账、提现或兑换货币。</dd>
              <dt>争议时限</dt><dd>签收后 {meta.disputeWindowHours} 小时内，每件仅可发起一次。</dd>
            </div>
          </div>
        ) : null}
        <h2>功能入口</h2>
        <div className="linklist">
          {shown.map(([href, title, desc]) => (
            <Link key={href} href={href}><strong>{title}</strong><span>{desc}</span></Link>
          ))}
        </div>
      </main>
    </>
  );
}
