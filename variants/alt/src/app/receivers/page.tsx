"use client";
import { useEffect, useState } from "react";
import { Nav, useMe, api, ErrorBox } from "../../components/ui";

export default function ReceiversPage() {
  const user = useMe();
  const [list, setList] = useState<any[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { api("/api/receivers").then((d) => setList(d.receivers)).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>接收方名录</h1>
        <p className="lead">接收方只接收对应类别的已验收捐赠品；余量按生效中的匹配、在途、已入库与争议中的件数计算。</p>
        <ErrorBox message={error} />
        <div className="item-grid" data-testid="receiver-list">
          {list.map((r) => (
            <article key={r.id} className="item-card" data-testid={"receiver-" + r.id}>
              <h3>{r.name}</h3>
              <span className="muted">编号 {r.id}</span>
              <span>接收类别：{r.categories.join("、")}</span>
              <span>配额 {r.quota} 件，已用 {r.used}，余量 <strong>{r.remaining}</strong></span>
            </article>
          ))}
        </div>
      </main>
    </>
  );
}
