"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice, APPT_STATUS_LABEL, TASK_STATUS_LABEL } from "../../components/ui";

export default function AppointmentsPage() {
  const user = useMe();
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pickerMap, setPickerMap] = useState<Record<string, string>>({});
  const [slotMap, setSlotMap] = useState<Record<string, string>>({});
  const load = useCallback(() => { if (!user) return; api("/api/appointments").then((d) => setRows(d.appointments)).catch((e) => setError(e.message)); }, [user]);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => { if (user) api("/api/meta").then(setMeta).catch(() => {}); }, [user]);
  async function act(fn: () => Promise<any>, okMsg: string) {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); setNotice(okMsg); load(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  }
  const allSlots = (meta?.slots || []).flatMap((d: any) => d.slots.map((s: any) => ({ start: s.start, end: s.end }))).filter((s: any) => Date.parse(s.start) > Date.now());
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>取件预约与派单</h1>
        <p className="lead">居民为自己已受理的待取件物品预约 30 分钟时段，站点确认后由调度员按班次、路线与载重派单；出发前可改约或取消，出发后只能由调度员登记退件。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        <div className="card table-wrap">
          <table>
            <thead><tr><th>预约</th><th>物品</th><th>居民</th><th>时段</th><th>楼牌 / 路线</th><th>状态</th><th>取件员</th><th>操作</th></tr></thead>
            <tbody>
              {rows.map((a) => {
                const sitePickers = (meta?.pickers || []).filter((p: any) => p.siteId === a.siteId).map((p: any) => ({ id: p.id, name: p.name, shifts: p.shifts.filter((s: any) => s.siteId === a.siteId && s.route === a.route).map((s: any) => s.route + "/" + s.capacityKg + "kg") }));
                const preferredSlot = (allSlots.find((s: any) => !rows.some((o: any) => o.id !== a.id && o.residentId === a.residentId && o.siteId === a.siteId && ["PENDING_CONFIRM", "CONFIRMED", "ASSIGNED"].includes(o.status) && Date.parse(o.slotStart) < Date.parse(s.end) && Date.parse(o.slotEnd) > Date.parse(s.start))) || allSlots[0] || { start: "", end: "" });
                const chosenSlot = slotMap[a.id] || (preferredSlot.start ? preferredSlot.start + "|" + preferredSlot.end : "");
                const chosenPicker = pickerMap[a.id] || (sitePickers[0] ? sitePickers[0].id : "");
                return (
                  <tr key={a.id} data-testid={"appt-" + a.id}>
                    <td className="mono">{a.id}</td>
                    <td><Link href={"/items/" + a.itemId}>{a.itemTitle || a.itemId}</Link></td>
                    <td>{a.residentName || a.residentId}</td>
                    <td>{a.slotStart.slice(0, 16).replace("T", " ")} – {a.slotEnd.slice(11, 16)}</td>
                    <td>{a.buildingLabel}（{a.route}）</td>
                    <td><span className="badge accent" data-testid={"appt-status-" + a.id}>{APPT_STATUS_LABEL[a.status] || a.status}</span>{a.taskStatus ? <span className="muted"> · 任务 {TASK_STATUS_LABEL[a.taskStatus] || a.taskStatus}</span> : null}</td>
                    <td>{a.pickerName || "—"}</td>
                    <td>
                      {user && user.role === "registrar" && a.status === "PENDING_CONFIRM" ? (
                        <button type="button" data-testid={"confirm-appt-" + a.id} disabled={busy} onClick={() => act(() => api("/api/appointments/" + a.id + "/confirm", { method: "POST", body: { requestId: rid() } }), "预约已确认")}>确认预约</button>
                      ) : null}
                      {user && user.role === "dispatcher" && a.status === "CONFIRMED" ? (
                        <div className="row">
                          <select aria-label="选择取件员" data-testid={"picker-select-" + a.id} value={chosenPicker} onChange={(e) => setPickerMap(Object.assign({}, pickerMap, { [a.id]: e.target.value }))} style={{ minWidth: 120 }}>
                            {sitePickers.map((p: any) => <option key={p.id} value={p.id}>{p.name}（{p.shifts.join("、") || "无班次"}）</option>)}
                          </select>
                          <button type="button" data-testid={"dispatch-appt-" + a.id} disabled={busy} onClick={() => act(() => api("/api/appointments/" + a.id + "/dispatch", { method: "POST", body: { pickerId: chosenPicker, requestId: rid() } }), "已派单")}>派单</button>
                        </div>
                      ) : null}
                      {user && user.role === "resident" && a.residentId === user.id && ["PENDING_CONFIRM", "CONFIRMED"].includes(a.status) ? (
                        <div className="row">
                          <select aria-label="改约时段" value={chosenSlot} onChange={(e) => setSlotMap(Object.assign({}, slotMap, { [a.id]: e.target.value }))} style={{ minWidth: 170 }}>
                            {allSlots.slice(0, 24).map((s: any) => <option key={s.start} value={s.start + "|" + s.end}>{s.start.slice(0, 16).replace("T", " ")} – {s.end.slice(11, 16)}</option>)}
                          </select>
                          <button type="button" className="secondary" disabled={busy} onClick={() => { const p = chosenSlot.split("|"); return act(() => api("/api/appointments/" + a.id, { method: "PATCH", body: { slotStart: p[0], slotEnd: p[1], requestId: rid() } }), "已改约"); }}>改约</button>
                        </div>
                      ) : null}
                      {user && user.role === "resident" && a.residentId === user.id && (["PENDING_CONFIRM", "CONFIRMED"].includes(a.status) || (a.status === "ASSIGNED" && a.taskStatus === "ASSIGNED")) ? (
                        <button type="button" className="danger" style={{ marginTop: 6 }} disabled={busy} onClick={() => act(() => api("/api/appointments/" + a.id + "/cancel", { method: "POST", body: { reason: "居民取消", requestId: rid() } }), "预约已取消")}>取消预约</button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <tr><td colSpan={8} className="muted">暂无预约。</td></tr> : null}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
