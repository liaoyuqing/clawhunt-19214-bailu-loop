"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export const ROLE_LABEL: Record<string, string> = { resident: "居民", registrar: "登记员", dispatcher: "调度员", picker: "取件员", receiver: "接收方", supervisor: "主管" };
export const ITEM_STATUS_LABEL: Record<string, string> = { SUBMITTED: "待受理", REJECTED: "已拒收", ACCEPTED: "已受理·待取件", PENDING_MATCH: "待匹配", MATCHED: "已匹配", IN_TRANSIT: "运送中", RECEIVED: "已签收入库", DISPUTED: "争议中", AWAITING_REINSPECTION: "退回待验收", EXCHANGED: "置换成交" };
export const APPT_STATUS_LABEL: Record<string, string> = { PENDING_CONFIRM: "待站点确认", CONFIRMED: "已确认", ASSIGNED: "已派单", COMPLETED: "已完成", CANCELLED: "已取消" };
export const TASK_STATUS_LABEL: Record<string, string> = { ASSIGNED: "待出发", DEPARTED: "已出发", COMPLETED: "已交接", RETURNED: "已退件", CANCELLED: "已取消" };
export const CONDITION_LABEL: Record<string, string> = { NEW: "全新", GOOD: "成色良好", FAIR: "有使用痕迹" };
export const INTENT_LABEL: Record<string, string> = { DONATE: "公益捐赠", EXCHANGE: "旧物置换" };

export async function api(path: string, opts?: any): Promise<any> {
  const options: any = Object.assign({ method: "GET" }, opts || {});
  options.headers = Object.assign({}, (opts && opts.headers) || {});
  if (options.body && !(options.body instanceof FormData)) {
    options.headers["content-type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(path, options);
  const text = await res.text();
  let data: any;
  try { data = JSON.parse(text); } catch (e) { data = { ok: false, error: { code: "BAD_RESPONSE", message: text || "响应无法解析" } }; }
  if (!res.ok || !data.ok) {
    const err: any = new Error((data && data.error && data.error.message) || "请求失败");
    err.code = data && data.error ? data.error.code : "ERROR";
    err.status = res.status;
    throw err;
  }
  return data;
}

export function rid(): string {
  try { return crypto.randomUUID(); } catch (e) { return "req-" + Date.now() + "-" + Math.floor(Math.random() * 100000); }
}

export function useMe() {
  const [user, setUser] = useState<any>(undefined);
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    api("/api/session").then((d) => { if (alive) { setUser(d.user); if (!d.user) router.replace("/login"); } }).catch(() => { if (alive) { setUser(null); router.replace("/login"); } });
    return () => { alive = false; };
  }, [router]);
  return user;
}

export function Nav({ user }: { user: any }) {
  const links: [string, string][] = [["/", "工作台"], ["/items", "物品"], ["/receivers", "接收方"]];
  if (user) {
    const r = user.role;
    links.push(["/appointments", "预约"]);
    if (r === "picker" || r === "dispatcher" || r === "resident") links.push(["/tasks", "取件任务"]);
    if (r === "resident" || r === "supervisor") links.push(["/exchanges", "置换"]);
    links.push(["/points", "积分"]);
    links.push(["/disputes", "争议"]);
    if (r === "supervisor" || r === "registrar") links.push(["/audit", "审计"]);
    if (r === "supervisor") links.push(["/admin", "管理"]);
  }
  return (
    <header className="topbar">
      <span className="brand">白鹭 · 社区旧物循环站</span>
      <nav aria-label="主导航">
        {links.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
      </nav>
      <span className="who">
        {user ? <span>{user.name}（{ROLE_LABEL[user.role] || user.role}）</span> : <Link href="/login" style={{ color: "#fff" }}>去登录</Link>}
        {user ? <button className="secondary" style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }} onClick={async () => { try { await api("/api/session", { method: "DELETE" }); } catch (e) {} window.location.href = "/login"; }}>退出</button> : null}
      </span>
    </header>
  );
}

export function ErrorBox({ message }: { message: string }) {
  if (!message) return null;
  return <div className="alert" role="alert" data-testid="error-box">{message}</div>;
}

export function Notice({ message }: { message: string }) {
  if (!message) return null;
  return <div className="notice" role="status">{message}</div>;
}
