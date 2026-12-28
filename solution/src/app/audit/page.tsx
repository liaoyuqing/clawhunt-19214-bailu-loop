"use client";
import { useEffect, useState } from "react";
import { Nav, useMe, api, ErrorBox } from "../../components/ui";

export default function AuditPage() {
  const user = useMe();
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    api("/api/audit?limit=200").then((d) => { setRows(d.audit); setTotal(d.total); }).catch((e) => setError(e.message));
  }, [user]);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>只追加审计</h1>
        <p className="lead">审计仅追加、不更新旧记录，字段含操作者、角色、动作、对象、必要前后值、请求号及服务端时间；被拒的越权与校验失败尝试也会记录，且不摘录会话凭据或无关隐私。</p>
        <ErrorBox message={error} />
        <p className="muted">共 {total} 条，显示最近 {rows.length} 条。</p>
        <div className="card table-wrap">
          <table data-testid="audit-table">
            <thead><tr><th>#</th><th>时间</th><th>操作者 / 角色</th><th>动作</th><th>对象</th><th>结果</th><th>请求号</th><th>前后值</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} data-testid="audit-row" data-result={a.result} data-action={a.action}>
                  <td>{a.id}</td>
                  <td>{a.createdAt}</td>
                  <td>{a.actorId || "匿名"} / {a.actorRole || "—"}</td>
                  <td>{a.action}</td>
                  <td className="mono">{a.objectType}{a.objectId ? " / " + a.objectId : ""}</td>
                  <td>{a.result}</td>
                  <td className="mono">{a.requestId || "—"}</td>
                  <td className="mono">{JSON.stringify(a.before)} → {JSON.stringify(a.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
