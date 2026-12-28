"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice } from "../../components/ui";

export default function ExchangesPage() {
  const user = useMe();
  const [cand, setCand] = useState<any>({ candidates: [], mine: [] });
  const [offers, setOffers] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mineId, setMineId] = useState("");
  const [targetId, setTargetId] = useState("");
  const load = useCallback(() => {
    if (!user) return;
    api("/api/exchanges/candidates").then((d) => { setCand(d); setMineId((v) => v || (d.mine[0] ? d.mine[0].id : "")); setTargetId((v) => v || (d.candidates[0] ? d.candidates[0].id : "")); }).catch((e) => setError(e.message));
    api("/api/exchanges").then((d) => setOffers(d.offers)).catch(() => {});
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
        <h1>旧物置换</h1>
        <p className="lead">置换物品须双方确认后同事务锁定成交，并发或重复确认只成一单；已匹配或已锁定物品不得另配。成交后按公开规则为双方发分。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        {user && user.role === "resident" ? (
          <section className="card">
            <h2>发起置换邀约</h2>
            <p className="muted">我的待匹配置换物品 {cand.mine.length} 件；其他居民的待匹配置换物品 {cand.candidates.length} 件。</p>
            <form onSubmit={(e) => { e.preventDefault(); act(() => api("/api/exchanges", { method: "POST", body: { itemId: mineId, targetItemId: targetId, requestId: rid() } }), "置换邀约已发出，等待对方确认"); }}>
              <div className="row">
                <div className="field" style={{ maxWidth: 260 }}><label htmlFor="ex-mine">我的置换物品</label><select id="ex-mine" value={mineId} onChange={(e) => setMineId(e.target.value)}>{cand.mine.map((it: any) => <option key={it.id} value={it.id}>{it.title}（{it.qty} 件）</option>)}</select></div>
                <div className="field" style={{ maxWidth: 260 }}><label htmlFor="ex-target">期望交换的物品</label><select id="ex-target" value={targetId} onChange={(e) => setTargetId(e.target.value)}>{cand.candidates.map((it: any) => <option key={it.id} value={it.id}>{it.title}（{it.ownerName}）</option>)}</select></div>
                <button type="submit" disabled={busy || !mineId || !targetId}>发出邀约</button>
              </div>
            </form>
            <p className="muted">尚未取件并完成交接的置换物品，需要先由居民预约取件、双方确认交接后进入待匹配状态。</p>
          </section>
        ) : null}
        <section className="card table-wrap">
          <h2>置换邀约</h2>
          <table>
            <thead><tr><th>邀约</th><th>双方物品</th><th>发起 / 对方</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {offers.map((o) => (
                <tr key={o.id} data-testid={"offer-" + o.id}>
                  <td className="mono">{o.id}</td>
                  <td><Link href={"/items/" + o.itemA}>{o.itemATitle}</Link> ↔ <Link href={"/items/" + o.itemB}>{o.itemBTitle}</Link></td>
                  <td>{o.proposerId} / {o.partnerId}</td>
                  <td><span className="badge">{o.status}</span>{o.dealId ? <span className="muted"> · 成交单 {o.dealId}</span> : null}</td>
                  <td>
                    {user && user.role === "resident" && user.id === o.partnerId && (o.status === "PENDING" || o.status === "DEAL") ? (
                      <button type="button" data-testid={"confirm-offer-" + o.id} disabled={busy} onClick={() => act(() => api("/api/exchanges/" + o.id + "/confirm", { method: "POST", body: { requestId: rid() } }), o.status === "DEAL" ? "已成交（重复确认不新增成交单）" : "置换已成交并锁定物品")}>{o.status === "DEAL" ? "查看成交" : "确认成交"}</button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {offers.length === 0 ? <tr><td colSpan={5} className="muted">暂无置换邀约。</td></tr> : null}
            </tbody>
          </table>
        </section>
      </main>
    </>
  );
}
