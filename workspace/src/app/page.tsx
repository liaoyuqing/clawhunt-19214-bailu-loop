"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Nav, ROLE_LABEL, useMe, api } from "../components/ui";

export default function HomePage() {
  const user = useMe();
  const [meta, setMeta] = useState<any>(null);
  useEffect(() => { api("/api/meta").then(setMeta).catch(() => {}); }, []);
  const links: [string, string, string][] = [
    ["/items", "物品登记", "按角色浏览与筛选旧物，居民登记本人旧物"],
    ["/receivers", "接收方名录", "三家虚构接收方的类别与余量"],
    ["/points", "社区积分", "本人余额、公开规则版本与历史流水（只读）"],
    ["/audit", "基础审计", "查看已记录的操作时间线"],
  ];
  const shown = user ? links.filter(([href]) => !(href === "/audit" && user.role !== "supervisor" && user.role !== "registrar")) : links.slice(0, 2);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>工作台</h1>
        {user ? <p className="lead">{user.name}，你好。当前身份：{ROLE_LABEL[user.role] || user.role}。</p> : null}
        {!user && user !== undefined ? <p className="lead"><Link href="/login">前往登录</Link></p> : null}
        {meta ? (
          <div className="card">
            <strong>站点与规则</strong>
            <div className="kv" style={{ marginTop: 8 }}>
              <dt>站点</dt><dd>{meta.sites.map((s: any) => s.name).join("、")}</dd>
              <dt>旧物类别</dt><dd>{meta.categories.map((c: any) => c.name).join("、")}</dd>
              <dt>积分规则</dt><dd>版本 {meta.rule?.version}；积分不具现金价值。</dd>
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
