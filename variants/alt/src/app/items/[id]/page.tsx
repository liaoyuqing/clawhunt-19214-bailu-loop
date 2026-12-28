"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice, ITEM_STATUS_LABEL, CONDITION_LABEL, INTENT_LABEL, APPT_STATUS_LABEL, TASK_STATUS_LABEL, ROLE_LABEL } from "../../../components/ui";

export default function ItemDetailPage() {
  const params = useParams();
  const id = String((params && (params as any).id) || "");
  const user = useMe();
  const [detail, setDetail] = useState<any>(null);
  const [meta, setMeta] = useState<any>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState({ title: "", qty: 1, condition: "GOOD", description: "" });
  const [rejectReason, setRejectReason] = useState("");
  const [amend, setAmend] = useState({ note: "", condition: "GOOD" });
  const [receiverId, setReceiverId] = useState("");
  const [slot, setSlot] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const photoRef = useRef<any>(null);
  const disputePhotoRef = useRef<any>(null);
  const [editInit, setEditInit] = useState(false);

  const load = useCallback(() => {
    if (!id || !user) return;
    api("/api/items/" + id).then((d) => {
      setDetail(d);
      if (!editInit) { setEdit({ title: d.item.title, qty: d.item.qty, condition: d.item.condition, description: d.item.description }); setEditInit(true); }
      setAmend((a) => ({ note: a.note, condition: a.condition === "GOOD" ? d.item.condition : a.condition }));
    }).catch((e) => setError(e.message));
  }, [id, user, editInit]);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => { api("/api/meta").then((m) => {
    setMeta(m);
    const firstSlot = (m.slots || []).flatMap((d: any) => d.slots).find((s: any) => Date.parse(s.start) > Date.now());
    if (firstSlot) setSlot(firstSlot.start + "|" + firstSlot.end);
  }).catch(() => {}); }, []);

  async function act(fn: () => Promise<any>, okMsg: string) {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); setNotice(okMsg); load(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  }

  if (user === undefined) return (<><Nav user={null} /><main className="container"><p className="lead">正在确认登录状态…</p></main></>);
  if (!detail) return (<><Nav user={user} /><main className="container"><h1>物品详情</h1><ErrorBox message={error} /><p className="lead">正在读取…</p></main></>);

  const item = detail.item;
  const snapshot = detail.snapshotRow ? detail.snapshotRow.snapshot : null;
  const isOwner = user && user.role === "resident" && user.id === item.residentId;
  const isRegistrarHere = user && user.role === "registrar" && user.siteId === item.siteId;
  const isDispatcherHere = user && user.role === "dispatcher" && user.siteId === item.siteId;
  const isReceiverHere = user && user.role === "receiver" && detail.assignment && detail.assignment.receiverId === user.receiverId;
  const activeAppt = detail.appointment && ["PENDING_CONFIRM", "CONFIRMED", "ASSIGNED"].includes(detail.appointment.status);
  const buildings = (meta?.buildings || []).filter((b: any) => b.siteId === item.siteId);
  const allSlots = (meta?.slots || []).flatMap((d: any) => d.slots.map((s: any) => ({ start: s.start, end: s.end, date: d.date })));
  const compatibleReceivers = (meta?.receivers || []).filter((r: any) => r.categories.includes(item.categoryId));
  const effectiveReceiver = receiverId || (compatibleReceivers[0] ? compatibleReceivers[0].id : "");
  const effectiveBuilding = buildingId || (buildings[0] ? buildings[0].id : "");
  const canOpenDispute = item.status === "RECEIVED" && !detail.dispute && (isOwner || isReceiverHere);

  async function submitPhotos(e: any) {
    e.preventDefault();
    const input = photoRef.current;
    const files: any[] = input && input.files ? Array.from(input.files as any) as any[] : [];
    setError(""); setNotice("");
    if (!files.length) { setError("请选择至少一张照片"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append("photos", f);
      fd.append("requestId", rid());
      await api("/api/items/" + id + "/photos", { method: "POST", body: fd });
      setNotice("照片已上传并脱敏保存");
      if (input) input.value = "";
      load();
    } catch (e2: any) { setError(e2.message); }
    setBusy(false);
  }

  async function submitDispute(e: any) {
    e.preventDefault();
    setError(""); setNotice("");
    const input = disputePhotoRef.current;
    const files: any[] = input && input.files ? Array.from(input.files as any) as any[] : [];
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("reason", disputeReason);
      for (const f of files) fd.append("photos", f);
      fd.append("requestId", rid());
      await api("/api/items/" + id + "/disputes", { method: "POST", body: fd });
      setNotice("争议已提交，等待主管裁定");
      setDisputeReason("");
      if (input) input.value = "";
      load();
    } catch (e2: any) { setError(e2.message); }
    setBusy(false);
  }

  return (
    <>
      <Nav user={user} />
      <main className="container">
        <p><Link href="/items">← 返回物品列表</Link></p>
        <h1><span data-testid="item-detail-title">{item.title}</span> <span className="badge" data-testid="item-detail-status">{ITEM_STATUS_LABEL[item.status] || item.status}</span></h1>
        <ErrorBox message={error} />
        <Notice message={notice} />
        <section className="card">
          <h2>登记信息</h2>
          <dl className="kv">
            <dt>编号</dt><dd className="mono">{item.id}</dd>
            <dt>登记人</dt><dd>{detail.resident?.name || item.residentId}（{item.siteId}）</dd>
            <dt>类别 / 数量</dt><dd>{item.categoryName} × {item.qty}</dd>
            <dt>成色 / 意向</dt><dd>{CONDITION_LABEL[item.condition]} / {INTENT_LABEL[item.intent]}</dd>
            <dt>说明</dt><dd>{item.description || "（未填写）"}</dd>
            {item.rejectReason ? (<><dt>拒收原因</dt><dd>{item.rejectReason}</dd></>) : null}
          </dl>
          {detail.photos && detail.photos.length ? (
            <div className="thumbs">
              {detail.photos.map((p: any) => (
                <a key={p.id} href={p.mainUrl} target="_blank" rel="noreferrer"><img src={p.thumbUrl} alt={"登记照片 " + p.id} data-testid="photo-thumb" width={96} height={96} /></a>
              ))}
            </div>
          ) : null}
        </section>

        {isOwner && item.status === "SUBMITTED" ? (
          <>
            <section className="card">
              <h2>修改登记（受理前可改）</h2>
              <form onSubmit={(e) => { e.preventDefault(); act(() => api("/api/items/" + id, { method: "PATCH", body: { title: edit.title, qty: Number(edit.qty), condition: edit.condition, description: edit.description, requestId: rid() } }), "已保存修改"); }} data-testid="edit-item-form">
                <div className="row">
                  <div className="field"><label htmlFor="edit-title">名称</label><input id="edit-title" data-testid="edit-title-input" value={edit.title} onChange={(e) => setEdit(Object.assign({}, edit, { title: e.target.value }))} /></div>
                  <div className="field" style={{ maxWidth: 120 }}><label htmlFor="edit-qty">数量</label><input id="edit-qty" type="number" min={1} max={20} value={edit.qty} onChange={(e) => setEdit(Object.assign({}, edit, { qty: e.target.value as any }))} /></div>
                  <div className="field" style={{ maxWidth: 170 }}><label htmlFor="edit-cond">成色</label><select id="edit-cond" value={edit.condition} onChange={(e) => setEdit(Object.assign({}, edit, { condition: e.target.value }))}><option value="NEW">全新</option><option value="GOOD">成色良好</option><option value="FAIR">有使用痕迹</option></select></div>
                </div>
                <div className="field"><label htmlFor="edit-desc">说明</label><textarea id="edit-desc" value={edit.description} onChange={(e) => setEdit(Object.assign({}, edit, { description: e.target.value }))} /></div>
                <button type="submit" className="secondary" data-testid="edit-item-submit" disabled={busy}>保存修改</button>
              </form>
            </section>
            <section className="card">
              <h2>登记照片（最多 3 张）</h2>
              <form onSubmit={submitPhotos} data-testid="photo-form">
                <div className="field">
                  <label htmlFor="photo-input">选择照片（JPEG / PNG / WebP，单张不超过 5MB，服务端会剥离定位等元数据并生成主图与缩略图）</label>
                  <input ref={photoRef} id="photo-input" type="file" accept="image/jpeg,image/png,image/webp" multiple data-testid="photo-input" />
                </div>
                <button type="submit" data-testid="photo-submit" disabled={busy}>上传照片</button>
              </form>
              <p className="muted" style={{ marginTop: 8 }}>已有 {detail.photos.length} 张；受理后照片随快照锁定。</p>
            </section>
          </>
        ) : null}

        {isOwner && item.status === "ACCEPTED" && !activeAppt ? (
          <section className="card">
            <h2>预约取件时段</h2>
            <form onSubmit={(e) => { e.preventDefault(); const parts = slot.split("|"); act(() => api("/api/items/" + id + "/appointments", { method: "POST", body: { slotStart: parts[0], slotEnd: parts[1], buildingId: effectiveBuilding, requestId: rid() } }), "取件预约已提交，等待站点确认"); }} data-testid="booking-form">
              <div className="row">
                <div className="field">
                  <label htmlFor="book-slot">取件时段（北京时间，30 分钟一段）</label>
                  <select id="book-slot" data-testid="book-slot-select" value={slot} onChange={(e) => setSlot(e.target.value)}>
                    {allSlots.filter((s: any) => Date.parse(s.start) > Date.now()).map((s: any) => <option key={s.start} value={s.start + "|" + s.end}>{s.start.slice(0, 16).replace("T", " ")} – {s.end.slice(11, 16)}</option>)}
                  </select>
                </div>
                <div className="field" style={{ maxWidth: 240 }}>
                  <label htmlFor="book-building">合成楼牌（不采集真实门牌）</label>
                  <select id="book-building" data-testid="book-building-select" value={effectiveBuilding} onChange={(e) => setBuildingId(e.target.value)}>
                    {buildings.map((b: any) => <option key={b.id} value={b.id}>{b.label}（{b.route}）</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" data-testid="book-submit" disabled={busy}>提交预约</button>
            </form>
          </section>
        ) : null}

        {isRegistrarHere ? (
          <section className="card">
            <h2>登记员操作</h2>
            {item.status === "SUBMITTED" ? (
              <>
                <div className="row">
                  <button type="button" data-testid="accept-item" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/accept", { method: "POST", body: { requestId: rid() } }), "已受理并生成快照")}>受理并生成快照</button>
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <div className="field"><label htmlFor="reject-reason">拒收原因</label><input id="reject-reason" data-testid="reject-reason-input" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} /></div>
                  <button type="button" className="danger" data-testid="reject-item" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/reject", { method: "POST", body: { reason: rejectReason, requestId: rid() } }), "已拒收")}>拒收</button>
                </div>
              </>
            ) : null}
            {snapshot ? (
              <form onSubmit={(e) => { e.preventDefault(); act(() => api("/api/items/" + id + "/amendments", { method: "POST", body: { note: amend.note, patch: { condition: amend.condition }, requestId: rid() } }), "修订单已追加"); }} data-testid="amendment-form">
                <h3>追加修订单（只追加，不改快照）</h3>
                <div className="row">
                  <div className="field"><label htmlFor="amend-note">修订说明</label><input id="amend-note" data-testid="amendment-note-input" value={amend.note} onChange={(e) => setAmend(Object.assign({}, amend, { note: e.target.value }))} /></div>
                  <div className="field" style={{ maxWidth: 170 }}><label htmlFor="amend-cond">修订成色</label><select id="amend-cond" data-testid="amendment-condition-select" value={amend.condition} onChange={(e) => setAmend(Object.assign({}, amend, { condition: e.target.value }))}><option value="NEW">全新</option><option value="GOOD">成色良好</option><option value="FAIR">有使用痕迹</option></select></div>
                  <button type="submit" className="secondary" data-testid="amendment-submit" disabled={busy}>追加修订单</button>
                </div>
              </form>
            ) : null}
            {item.status === "PENDING_MATCH" && item.intent === "DONATE" ? (
              <div className="row" style={{ marginTop: 10 }}>
                <div className="field" style={{ maxWidth: 280 }}>
                  <label htmlFor="match-receiver">接收方（按类别与余量）</label>
                  <select id="match-receiver" data-testid="match-receiver-select" value={effectiveReceiver} onChange={(e) => setReceiverId(e.target.value)}>
                    {compatibleReceivers.map((r: any) => <option key={r.id} value={r.id}>{r.name}（余量 {r.remaining}）</option>)}
                  </select>
                </div>
                <button type="button" data-testid="match-submit" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/match", { method: "POST", body: { receiverId: effectiveReceiver, requestId: rid() } }), "已匹配唯一接收方")}>匹配接收方</button>
              </div>
            ) : null}
            {item.status === "MATCHED" ? (
              <div className="row" style={{ marginTop: 10 }}><button type="button" data-testid="transit-submit" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/transit", { method: "POST", body: { requestId: rid() } }), "已登记交运")}>登记交运</button></div>
            ) : null}
            {item.status === "RECEIVED" && !detail.dispute && !(detail.points || []).length ? (
              <div className="row" style={{ marginTop: 10 }}><button type="button" data-testid="award-submit" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/award", { method: "POST", body: { requestId: rid() } }), "验收完成并发分")}>验收发分</button></div>
            ) : null}
          </section>
        ) : null}

        {isReceiverHere && item.status === "IN_TRANSIT" ? (
          <section className="card">
            <h2>接收方确认</h2>
            <p className="muted">接收方只能确认本人单据签收，不能修改数量或静默退回；如有差异，请在签收后 72 小时内发起争议并举证。</p>
            <button type="button" data-testid="receive-submit" disabled={busy} onClick={() => act(() => api("/api/items/" + id + "/receive", { method: "POST", body: { requestId: rid() } }), "已确认签收入库")}>确认签收入库</button>
          </section>
        ) : null}

        {canOpenDispute ? (
          <section className="card">
            <h2>发起争议（签收后 72 小时内，每件一次）</h2>
            <form onSubmit={submitDispute} data-testid="dispute-form">
              <div className="field"><label htmlFor="dispute-reason">争议原因（必填，至少 4 个字）</label><textarea id="dispute-reason" data-testid="dispute-reason-input" value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} maxLength={500} /></div>
              <div className="field"><label htmlFor="dispute-photo">补充照片（可选，至多 3 张）</label><input ref={disputePhotoRef} id="dispute-photo" type="file" accept="image/jpeg,image/png,image/webp" multiple data-testid="dispute-photo-input" /></div>
              <button type="submit" data-testid="dispute-submit" disabled={busy}>提交争议</button>
            </form>
          </section>
        ) : null}

        {detail.snapshotRow ? (
          <section className="card" data-testid="item-snapshot">
            <h2>受理快照（不可变）</h2>
            <dl className="kv">
              <dt>快照时间</dt><dd>{snapshot.acceptedAt}</dd>
              <dt>受理人</dt><dd>{snapshot.acceptedBy}</dd>
              <dt>名称 / 数量</dt><dd>{snapshot.title} × {snapshot.qty}</dd>
              <dt>成色 / 意向</dt><dd>{CONDITION_LABEL[snapshot.condition]} / {INTENT_LABEL[snapshot.intent]}</dd>
              <dt>说明</dt><dd>{snapshot.description || "（未填写）"}</dd>
              <dt>照片编号</dt><dd className="mono">{(snapshot.photos || []).join("、") || "（无）"}</dd>
            </dl>
            <h3>追加修订单</h3>
            <ul data-testid="amendment-list">
              {(detail.amendments || []).map((a: any) => <li key={a.id}>{a.createdAt} · {a.note} · 修订 {JSON.stringify(a.patch)}</li>)}
              {!(detail.amendments || []).length ? <li className="muted">暂无修订单</li> : null}
            </ul>
          </section>
        ) : null}

        {detail.assignment ? (
          <section className="card">
            <h2>去向与签收</h2>
            <dl className="kv">
              <dt>接收方</dt><dd>{detail.assignment.receiverId}{detail.assignment.receiverId === user?.receiverId ? "（本机构）" : ""}</dd>
              <dt>匹配时间</dt><dd>{detail.assignment.matchedAt}</dd>
              <dt>交运时间</dt><dd>{detail.assignment.transitAt || "（尚未交运）"}</dd>
              <dt>签收时间</dt><dd>{detail.assignment.receivedAt || "（尚未签收）"}</dd>
            </dl>
            <p className="muted">居民只看到脱敏去向（接收方编号）与签收时间，不展示接收方内部信息。</p>
          </section>
        ) : null}

        {detail.appointment || detail.task ? (
          <section className="card">
            <h2>取件与交接</h2>
            {detail.appointment ? (
              <dl className="kv">
                <dt>预约时段</dt><dd>{detail.appointment.slotStart} – {detail.appointment.slotEnd}</dd>
                <dt>预约状态</dt><dd>{APPT_STATUS_LABEL[detail.appointment.status] || detail.appointment.status}</dd>
                <dt>楼牌 / 路线</dt><dd>{detail.appointment.buildingLabel || detail.appointment.buildingId}（{detail.appointment.route}）</dd>
                <dt>取件员</dt><dd>{detail.appointment.pickerName || "（尚未派单）"}</dd>
              </dl>
            ) : null}
            {detail.task ? (
              <dl className="kv" style={{ marginTop: 8 }}>
                <dt>任务状态</dt><dd>{TASK_STATUS_LABEL[detail.task.status] || detail.task.status}</dd>
                <dt>到场核对</dt><dd>{detail.task.check ? ("数量 " + detail.task.check.checkedQty + " · " + CONDITION_LABEL[detail.task.check.checkedCondition] + (detail.task.check.anomalyNote ? " · 异常：" + detail.task.check.anomalyNote : "")) : "（尚未核对）"}</dd>
                <dt>交接快照</dt><dd>{detail.task.handover ? ("双方确认于 " + detail.task.handover.confirmedAt) : "（尚未生成）"}</dd>
              </dl>
            ) : null}
            <p><Link href="/appointments">前往预约页处理确认/派单/改约</Link> · <Link href="/tasks">前往任务页处理出发/核对/交接/退件</Link></p>
          </section>
        ) : null}

        {detail.dispute ? (
          <section className="card">
            <h2>争议</h2>
            <dl className="kv">
              <dt>状态</dt><dd><span className="badge warn">{detail.dispute.status === "OPEN" ? "待裁定" : "已裁定"}</span> {detail.dispute.outcome ? ("结果：" + detail.dispute.outcome) : ""}</dd>
              <dt>发起人</dt><dd>{detail.dispute.openedBy}（{ROLE_LABEL[detail.dispute.openerRole] || detail.dispute.openerRole}）</dd>
              <dt>原因</dt><dd>{detail.dispute.reason}</dd>
              <dt>举证照片</dt><dd>{(detail.dispute.photos || []).length} 张</dd>
              {detail.dispute.ruleNote ? (<><dt>裁定说明</dt><dd>{detail.dispute.ruleNote}（{detail.dispute.ruledBy}，{detail.dispute.ruledAt}）</dd></>) : null}
            </dl>
            <p><Link href="/disputes">前往争议页查看举证与裁定</Link></p>
          </section>
        ) : null}

        {(detail.points || []).length ? (
          <section className="card">
            <h2>本件积分流水</h2>
            <ul>
              {detail.points.map((p: any) => <li key={p.id}>{p.createdAt} · {p.reason} · {p.delta > 0 ? "+" : ""}{p.delta}（规则 {p.ruleVersion || "-"}）</li>)}
            </ul>
          </section>
        ) : null}

        {(detail.exchanges || []).length ? (
          <section className="card">
            <h2>置换邀约</h2>
            <ul>
              {detail.exchanges.map((o: any) => <li key={o.id}>{o.id} · {o.itemATitle} ↔ {o.itemBTitle} · 状态 {o.status}</li>)}
            </ul>
            <p><Link href="/exchanges">前往置换页确认邀约</Link></p>
          </section>
        ) : null}
      </main>
    </>
  );
}