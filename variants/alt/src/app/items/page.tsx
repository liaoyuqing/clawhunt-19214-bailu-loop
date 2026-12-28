"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice, ITEM_STATUS_LABEL, CONDITION_LABEL, INTENT_LABEL } from "../../components/ui";

export default function ItemsPage() {
  const user = useMe();
  const [meta, setMeta] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ title: "", categoryId: "books", qty: 1, condition: "GOOD", intent: "DONATE", description: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback((cat: string) => {
    if (!user) return;
    api("/api/items" + (cat ? "?category=" + encodeURIComponent(cat) : "")).then((d) => setItems(d.items)).catch((e) => setError(e.message));
  }, [user]);
  useEffect(() => { api("/api/meta").then(setMeta).catch(() => {}); }, []);
  useEffect(() => { load(category); }, [category, load]);
  async function submitItem(e: any) {
    e.preventDefault();
    setError(""); setNotice(""); setBusy(true);
    try {
      const payload = { title: form.title, categoryId: form.categoryId, qty: Number(form.qty), condition: form.condition, intent: form.intent, description: form.description, requestId: rid() };
      const d = await api("/api/items", { method: "POST", body: payload });
      setNotice("登记成功：" + d.item.title);
      setForm({ title: "", categoryId: form.categoryId, qty: 1, condition: "GOOD", intent: "DONATE", description: "" });
      load(category);
    } catch (e2: any) { setError(e2.message); }
    setBusy(false);
  }
  const isResident = user && user.role === "resident";
  const isPicker = user && user.role === "picker";
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>物品登记与流转</h1>
        {isPicker ? <p className="alert" role="alert">取件员只能查看本人任务，不能浏览物品列表。</p> : null}
        <div className="card">
          <div className="row">
            <div className="field" style={{ maxWidth: 280 }}>
              <label htmlFor="category-filter">按旧物类别筛选</label>
              <select id="category-filter" data-testid="category-filter" value={category} onChange={(e) => { setCategory(e.target.value); setError(""); }}>
                <option value="">全部类别</option>
                {(meta?.categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <span className="muted">当前列出 {items.length} 件；居民只看到本人登记，登记员/调度员看到本站点物品，接收方看到匹配给本机构的物品。</span>
          </div>
        </div>
        <ErrorBox message={error} />
        <Notice message={notice} />
        {isResident ? (
          <form className="card" onSubmit={submitItem} data-testid="new-item-form">
            <h2>登记一件旧物</h2>
            <div className="row">
              <div className="field">
                <label htmlFor="item-title-input">旧物名称（2-60 字）</label>
                <input id="item-title-input" data-testid="item-title-input" value={form.title} onChange={(e) => setForm(Object.assign({}, form, { title: e.target.value }))} maxLength={60} />
              </div>
              <div className="field" style={{ maxWidth: 180 }}>
                <label htmlFor="item-category-select">类别</label>
                <select id="item-category-select" data-testid="item-category-select" value={form.categoryId} onChange={(e) => setForm(Object.assign({}, form, { categoryId: e.target.value }))}>
                  {(meta?.categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="field" style={{ maxWidth: 120 }}>
                <label htmlFor="item-qty-input">数量</label>
                <input id="item-qty-input" data-testid="item-qty-input" type="number" min={1} max={20} value={form.qty} onChange={(e) => setForm(Object.assign({}, form, { qty: e.target.value }))} />
              </div>
              <div className="field" style={{ maxWidth: 170 }}>
                <label htmlFor="item-condition-select">成色</label>
                <select id="item-condition-select" data-testid="item-condition-select" value={form.condition} onChange={(e) => setForm(Object.assign({}, form, { condition: e.target.value }))}>
                  <option value="NEW">全新</option><option value="GOOD">成色良好</option><option value="FAIR">有使用痕迹</option>
                </select>
              </div>
              <div className="field" style={{ maxWidth: 170 }}>
                <label htmlFor="item-intent-select">意向</label>
                <select id="item-intent-select" data-testid="item-intent-select" value={form.intent} onChange={(e) => setForm(Object.assign({}, form, { intent: e.target.value }))}>
                  <option value="DONATE">公益捐赠</option><option value="EXCHANGE">旧物置换</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="item-description-input">说明（可选，不超过 500 字）</label>
              <textarea id="item-description-input" data-testid="item-description-input" value={form.description} onChange={(e) => setForm(Object.assign({}, form, { description: e.target.value }))} maxLength={500} />
            </div>
            <button type="submit" data-testid="item-submit" disabled={busy}>{busy ? "提交中…" : "提交登记"}</button>
            <p className="muted" style={{ marginTop: 8 }}>食品、药品、开封个护、危险品及含个人信息的物品会被拒收；每件最多 3 张照片，受理后不可再修改。</p>
          </form>
        ) : null}
        {!isPicker ? (
          <div className="item-grid" data-testid="item-list">
            {items.map((it) => (
              <article key={it.id} className="item-card" data-testid={"item-card-" + it.id} data-item-id={it.id} data-category={it.categoryId}>
                <h3><Link href={"/items/" + it.id} data-testid={"item-link-" + it.id}>{it.title}</Link></h3>
                <span className="muted">{it.categoryName} · 数量 {it.qty} · {CONDITION_LABEL[it.condition]} · {INTENT_LABEL[it.intent]}</span>
                <span><span className={"badge " + (it.status === "REJECTED" || it.status === "DISPUTED" ? "warn" : it.status === "RECEIVED" || it.status === "EXCHANGED" ? "ok" : "accent")} data-testid={"item-status-" + it.id}>{ITEM_STATUS_LABEL[it.status] || it.status}</span></span>
                <span className="mono muted">{it.id}</span>
              </article>
            ))}
            {items.length === 0 ? <p className="muted" data-testid="item-empty">没有符合条件的物品。</p> : null}
          </div>
        ) : null}
      </main>
    </>
  );
}
