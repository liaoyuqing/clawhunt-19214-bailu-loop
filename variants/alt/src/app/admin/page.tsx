"use client";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice, ROLE_LABEL } from "../../components/ui";

const ROLES = ["resident", "registrar", "dispatcher", "picker", "receiver", "supervisor"];
export default function AdminPage() {
  const user = useMe();
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<any>(null);
  const [bases, setBases] = useState<Record<string, number>>({});
  const [factors, setFactors] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!user) return;
    api("/api/users").then((d) => { setUsers(d.users); const map: Record<string, string> = {}; for (const u of d.users) map[u.id] = u.role; setRoles(map); }).catch((e) => setError(e.message));
    api("/api/meta").then((m) => { setMeta(m); setBases(m.rule.categoryBase); setFactors(m.rule.conditionFactors); }).catch(() => {});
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
        <h1>主管管理</h1>
        <p className="lead">主管管理角色与积分规则版本；角色变更与规则更新同事务写入审计。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        <section className="card table-wrap">
          <h2>角色管理</h2>
          <table>
            <thead><tr><th>用户</th><th>姓名</th><th>角色</th><th>操作</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} data-testid={"user-" + u.id}>
                  <td className="mono">{u.id}</td><td>{u.name}</td>
                  <td><select aria-label="角色" data-testid={"role-select-" + u.id} value={roles[u.id] || u.role} onChange={(e) => setRoles(Object.assign({}, roles, { [u.id]: e.target.value }))}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></td>
                  <td><button type="button" className="secondary" data-testid={"role-save-" + u.id} disabled={busy} onClick={() => act(() => api("/api/users/" + u.id + "/role", { method: "POST", body: { role: roles[u.id] || u.role, requestId: rid() } }), "角色已更新")}>保存角色</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>积分规则（当前版本 {meta?.rule?.version}，保存后生成新版本）</h2>
          <form onSubmit={(e) => { e.preventDefault(); act(() => api("/api/rules", { method: "POST", body: { categoryBase: bases, conditionFactors: factors, requestId: rid() } }), "新规则版本已生效"); }}>
            <div className="row">
              {Object.keys(bases).map((k) => (
                <div key={k} className="field" style={{ maxWidth: 120 }}><label htmlFor={"base-" + k}>{k} 基分</label><input id={"base-" + k} type="number" value={bases[k]} onChange={(e) => setBases(Object.assign({}, bases, { [k]: Number(e.target.value) }))} /></div>
              ))}
            </div>
            <div className="row">
              {Object.keys(factors).map((k) => (
                <div key={k} className="field" style={{ maxWidth: 140 }}><label htmlFor={"factor-" + k}>{k} 系数</label><input id={"factor-" + k} type="number" value={factors[k]} onChange={(e) => setFactors(Object.assign({}, factors, { [k]: Number(e.target.value) }))} /></div>
              ))}
            </div>
            <button type="submit" data-testid="rule-submit" disabled={busy}>发布新规则版本</button>
          </form>
        </section>
      </main>
    </>
  );
}
