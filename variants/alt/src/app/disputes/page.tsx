"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice } from "../../components/ui";

export default function DisputesPage() {
  const user = useMe();
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<Record<string, any>>({});
  const load = useCallback(() => { if (!user) return; api("/api/disputes").then((d) => setRows(d.disputes)).catch((e) => setError(e.message)); }, [user]);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => { if (user) api("/api/meta").then(setMeta).catch(() => {}); }, [user]);
  async function act(fn: () => Promise<any>, okMsg: string) {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); setNotice(okMsg); load(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  }
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>争议与退回</h1>
        <p className="lead">签收后 {meta?.disputeWindowHours || 72} 小时内，居民或接收方可附原因及至多 3 张补充照片发起一次争议；未决期间暂停该件匹配与积分入账。主管可裁定维持、退回居民或撤回发放，原经手人须回避。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        {rows.map((d) => {
          const r = rules[d.id] || { outcome: "UPHOLD", note: "" };
          return (
            <article key={d.id} className="card" data-testid={"dispute-" + d.id}>
              <h2><Link href={"/items/" + d.itemId}>{d.itemTitle || d.itemId}</Link> <span className="badge warn">{d.status === "OPEN" ? "待裁定" : "已裁定"}</span> {d.outcome ? <span className="badge">{d.outcome}</span> : null}</h2>
              <dl className="kv">
                <dt>争议编号</dt><dd className="mono">{d.id}</dd>
                <dt>发起人</dt><dd>{d.openedBy}（{d.openerRole}） · {d.createdAt}</dd>
                <dt>原因</dt><dd>{d.reason}</dd>
                <dt>举证照片</dt><dd>{(d.photos || []).length} 张 {(d.photos || []).map((p: any, i: number) => <a key={p.id} href={p.mainUrl} target="_blank" rel="noreferrer" style={{ marginRight: 6 }}>照片{i + 1}</a>)}</dd>
                {d.ruledBy ? (<><dt>裁定</dt><dd>{d.outcome} · {d.ruleNote}（{d.ruledBy}，{d.ruledAt}）</dd></>) : null}
              </dl>
              {user && user.role === "supervisor" && d.status === "OPEN" ? (
                <div className="row" style={{ marginTop: 8 }}>
                  <div className="field" style={{ maxWidth: 200 }}>
                    <label htmlFor={"rule-outcome-" + d.id}>裁定结果</label>
                    <select id={"rule-outcome-" + d.id} data-testid={"rule-outcome-" + d.id} value={r.outcome} onChange={(e) => setRules(Object.assign({}, rules, { [d.id]: Object.assign({}, r, { outcome: e.target.value }) }))}>
                      <option value="UPHOLD">维持原签收</option>
                      <option value="RETURN">退回居民并冲正</option>
                      <option value="REVOKE">撤回发放积分</option>
                    </select>
                  </div>
                  <div className="field"><label htmlFor={"rule-note-" + d.id}>裁定说明</label><input id={"rule-note-" + d.id} data-testid={"rule-note-" + d.id} value={r.note} onChange={(e) => setRules(Object.assign({}, rules, { [d.id]: Object.assign({}, r, { note: e.target.value }) }))} /></div>
                  <button type="button" data-testid={"rule-submit-" + d.id} disabled={busy} onClick={() => act(() => api("/api/disputes/" + d.id + "/rule", { method: "POST", body: { outcome: r.outcome, note: r.note, requestId: rid() } }), "争议已裁定")}>提交裁定</button>
                </div>
              ) : null}
            </article>
          );
        })}
        {rows.length === 0 ? <p className="muted">暂无争议。</p> : null}
      </main>
    </>
  );
}
