"use client";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice } from "../../components/ui";

export default function PointsPage() {
  const user = useMe();
  const [data, setData] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [form, setForm] = useState({ userId: "", delta: 10, reason: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!user) return;
    api("/api/points").then(setData).catch((e) => setError(e.message));
    if (user.role === "supervisor") {
      api("/api/points/adjustments").then((d) => setAdjustments(d.adjustments)).catch(() => {});
      api("/api/users").then((d) => { setUsers(d.users); setForm((f) => Object.assign({}, f, { userId: f.userId || (d.users.find((u: any) => u.role === "resident") || {}).id || "" })); }).catch(() => {});
    }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  async function act(fn: () => Promise<any>, okMsg: string) {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); setNotice(okMsg); load(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  }
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>社区积分</h1>
        <p className="lead">积分不具现金价值，不可转账、提现或兑换货币。每人只见本人余额与流水；退回、争议撤回或撤销登记只追加冲正，不改旧明细。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        <section className="card">
          <div className="row" style={{ alignItems: "center" }}>
            <div><span className="muted">当前余额</span> <strong style={{ fontSize: 28 }} data-testid="points-balance">{data ? data.balance : "…"}</strong></div>
            <div><span className="muted">生效规则版本</span> <strong data-testid="rule-version">{data?.rule?.version || "…"}</strong></div>
          </div>
          {data?.rule ? (
            <details style={{ marginTop: 10 }}>
              <summary>公开积分规则（只读常量）</summary>
              <p className="muted">公式：{data.rule.formula}；类别基分：{Object.entries(data.rule.categoryBase).map(([k, v]) => k + "=" + v).join("，")}；成色系数：{Object.entries(data.rule.conditionFactors).map(([k, v]) => k + "=" + v).join("，")}。</p>
            </details>
          ) : null}
        </section>
        <section className="card table-wrap">
          <h2>我的积分流水</h2>
          <table>
            <thead><tr><th>时间</th><th>类型</th><th>说明</th><th>变动</th><th>规则版本</th></tr></thead>
            <tbody>
              {(data?.entries || []).map((e: any) => (
                <tr key={e.id} data-testid="points-entry"><td>{e.createdAt}</td><td>{e.kind === "EARN" ? "入账" : e.kind === "REVERSAL" ? "冲正" : "主管调整"}</td><td>{e.reason}</td><td data-testid={"points-delta-" + e.id}>{e.delta > 0 ? "+" : ""}{e.delta}</td><td>{e.ruleVersion || "—"}</td></tr>
              ))}
              {!(data?.entries || []).length ? <tr><td colSpan={5} className="muted">暂无积分流水。</td></tr> : null}
            </tbody>
          </table>
        </section>
        {user && user.role === "supervisor" ? (
          <>
            <section className="card">
              <h2>提交积分调整申请（须另一名主管复核）</h2>
              <form onSubmit={(e) => { e.preventDefault(); act(() => api("/api/points/adjustments", { method: "POST", body: { userId: form.userId, delta: Number(form.delta), reason: form.reason, requestId: rid() } }), "调整申请已提交"); }} data-testid="adjustment-form">
                <div className="row">
                  <div className="field" style={{ maxWidth: 220 }}><label htmlFor="adj-user">居民</label><select id="adj-user" data-testid="adjustment-user" value={form.userId} onChange={(e) => setForm(Object.assign({}, form, { userId: e.target.value }))}>{users.filter((u: any) => u.role === "resident").map((u: any) => <option key={u.id} value={u.id}>{u.name}（{u.id}）</option>)}</select></div>
                  <div className="field" style={{ maxWidth: 130 }}><label htmlFor="adj-delta">分值（可负）</label><input id="adj-delta" data-testid="adjustment-delta" type="number" value={form.delta} onChange={(e) => setForm(Object.assign({}, form, { delta: e.target.value as any }))} /></div>
                  <div className="field"><label htmlFor="adj-reason">原因（至少 4 字）</label><input id="adj-reason" data-testid="adjustment-reason" value={form.reason} onChange={(e) => setForm(Object.assign({}, form, { reason: e.target.value }))} /></div>
                  <button type="submit" data-testid="adjustment-submit" disabled={busy}>提交申请</button>
                </div>
              </form>
            </section>
            <section className="card table-wrap">
              <h2>调整单</h2>
              <table>
                <thead><tr><th>编号</th><th>居民</th><th>分值</th><th>原因</th><th>状态</th><th>申请 / 复核</th><th>操作</th></tr></thead>
                <tbody>
                  {adjustments.map((a) => (
                    <tr key={a.id} data-testid={"adjustment-" + a.id}>
                      <td className="mono">{a.id}</td><td>{a.userId}</td><td>{a.delta > 0 ? "+" : ""}{a.delta}</td><td>{a.reason}</td><td>{a.status === "PENDING" ? "待复核" : a.status === "APPROVED" ? "已通过" : "已驳回"}</td><td>{a.requestedBy}{a.reviewedBy ? " / " + a.reviewedBy : ""}</td>
                      <td>
                        {a.status === "PENDING" && a.requestedBy !== (user && user.id) ? (
                          <div className="row">
                            <button type="button" data-testid={"approve-adjustment-" + a.id} disabled={busy} onClick={() => act(() => api("/api/points/adjustments/" + a.id + "/review", { method: "POST", body: { approve: true, requestId: rid() } }), "调整单已通过并入账")}>通过</button>
                            <button type="button" className="secondary" disabled={busy} onClick={() => act(() => api("/api/points/adjustments/" + a.id + "/review", { method: "POST", body: { approve: false, requestId: rid() } }), "调整单已驳回")}>驳回</button>
                          </div>
                        ) : a.status === "PENDING" ? <span className="muted">须另一名主管复核</span> : null}
                      </td>
                    </tr>
                  ))}
                  {adjustments.length === 0 ? <tr><td colSpan={7} className="muted">暂无调整单。</td></tr> : null}
                </tbody>
              </table>
            </section>
          </>
        ) : null}
      </main>
    </>
  );
}
