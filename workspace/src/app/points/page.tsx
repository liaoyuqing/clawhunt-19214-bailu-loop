"use client";
import { useEffect, useState } from "react";
import { Nav, useMe, api, ErrorBox } from "../../components/ui";

export default function PointsPage() {
  const user = useMe();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (user) api("/api/points").then(setData).catch((e) => setError(e.message)); }, [user]);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>社区积分</h1>
        <p className="lead">积分不具现金价值，不可转账、提现或兑换货币。当前页面为只读视图，每人只见本人余额与流水。</p>
        <ErrorBox message={error} />
        <section className="card">
          <div className="row" style={{ alignItems: "center" }}>
            <div><span className="muted">当前余额</span> <strong style={{ fontSize: 28 }} data-testid="points-balance">{data ? data.balance : "…"}</strong></div>
            <div><span className="muted">生效规则版本</span> <strong data-testid="rule-version">{data?.rule?.version || "…"}</strong></div>
          </div>
        </section>
        <section className="card table-wrap">
          <h2>我的积分流水</h2>
          <table>
            <thead><tr><th>时间</th><th>类型</th><th>说明</th><th>变动</th><th>规则版本</th></tr></thead>
            <tbody>
              {(data?.entries || []).map((e: any) => (
                <tr key={e.id} data-testid="points-entry"><td>{e.createdAt}</td><td>{e.kind === "EARN" ? "入账" : e.kind === "REVERSAL" ? "冲正" : "调整"}</td><td>{e.reason}</td><td>{e.delta > 0 ? "+" : ""}{e.delta}</td><td>{e.ruleVersion || "—"}</td></tr>
              ))}
              {!(data?.entries || []).length ? <tr><td colSpan={5} className="muted">暂无积分流水。</td></tr> : null}
            </tbody>
          </table>
        </section>
      </main>
    </>
  );
}
