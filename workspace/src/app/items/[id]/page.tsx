"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Nav, useMe, api, ErrorBox, ITEM_STATUS_LABEL, CONDITION_LABEL, INTENT_LABEL } from "../../../components/ui";

export default function ItemDetailPage() {
  const params = useParams();
  const id = String((params && (params as any).id) || "");
  const user = useMe();
  const [item, setItem] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user || !id) return;
    api("/api/items/" + id).then((d) => setItem(d.item)).catch((e) => setError(e.message));
  }, [user, id]);
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <p><Link href="/items">← 返回物品列表</Link></p>
        <h1><span data-testid="item-detail-title">{item ? item.title : "物品详情"}</span> {item ? <span className="badge" data-testid="item-detail-status">{ITEM_STATUS_LABEL[item.status] || item.status}</span> : null}</h1>
        <ErrorBox message={error} />
        {item ? (
          <section className="card">
            <dl className="kv">
              <dt>编号</dt><dd className="mono">{item.id}</dd>
              <dt>类别 / 数量</dt><dd>{item.categoryName} × {item.qty}</dd>
              <dt>成色 / 意向</dt><dd>{CONDITION_LABEL[item.condition]} / {INTENT_LABEL[item.intent]}</dd>
              <dt>说明</dt><dd>{item.description || "（未填写）"}</dd>
            </dl>
          </section>
        ) : <p className="lead">正在读取…</p>}
      </main>
    </>
  );
}
