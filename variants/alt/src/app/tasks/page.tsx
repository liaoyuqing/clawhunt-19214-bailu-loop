"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav, useMe, api, rid, ErrorBox, Notice, TASK_STATUS_LABEL, CONDITION_LABEL } from "../../components/ui";

export default function TasksPage() {
  const user = useMe();
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<Record<string, any>>({});
  const [returnReasons, setReturnReasons] = useState<Record<string, string>>({});
  const load = useCallback(() => { if (!user) return; api("/api/tasks").then((d) => setRows(d.tasks)).catch((e) => setError(e.message)); }, [user]);
  useEffect(() => { if (user) load(); }, [user, load]);
  async function act(fn: () => Promise<any>, okMsg: string) {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); setNotice(okMsg); load(); } catch (e: any) { setError(e.message); }
    setBusy(false);
  }
  return (
    <>
      <Nav user={user} />
      <main className="container">
        <h1>取件任务</h1>
        <p className="lead">取件员只见本人任务；到场核对数量与成色、记录异常，双方确认后生成交接快照。出发前居民可取消预约，出发后只能由调度员登记退件。</p>
        <ErrorBox message={error} />
        <Notice message={notice} />
        <div className="card table-wrap">
          <table>
            <thead><tr><th>任务</th><th>物品</th><th>居民 / 楼牌</th><th>时段</th><th>状态</th><th>核对与交接</th><th>操作</th></tr></thead>
            <tbody>
              {rows.map((t) => {
                const chk = checks[t.id] || { checkedQty: t.qty ?? 1, checkedCondition: t.categoryId ? "GOOD" : "GOOD", anomalyNote: "" };
                const setChk = (patch: any) => setChecks(Object.assign({}, checks, { [t.id]: Object.assign({}, chk, patch) }));
                const isMine = user && user.role === "picker" && t.pickerId === user.id;
                const isResident = user && user.role === "resident" && t.residentName && t.handover === null && t.residentName;
                return (
                  <tr key={t.id} data-testid={"task-" + t.id}>
                    <td className="mono">{t.id}</td>
                    <td><Link href={"/items/" + t.itemId}>{t.itemTitle || t.itemId}</Link></td>
                    <td>{t.residentName} / {t.buildingLabel}</td>
                    <td>{t.slotStart.slice(0, 16).replace("T", " ")} – {t.slotEnd.slice(11, 16)}</td>
                    <td><span className="badge accent" data-testid={"task-status-" + t.id}>{TASK_STATUS_LABEL[t.status] || t.status}</span></td>
                    <td>
                      {t.check ? (<span>核对：数量 {t.check.checkedQty} · {CONDITION_LABEL[t.check.checkedCondition] || t.check.checkedCondition}{t.check.anomalyNote ? " · 异常：" + t.check.anomalyNote : ""}</span>) : <span className="muted">尚未核对</span>}
                      {t.handover ? <div className="muted">交接快照 {t.handover.confirmedAt}</div> : null}
                    </td>
                    <td>
                      {isMine && t.status === "ASSIGNED" ? <button type="button" data-testid={"depart-task-" + t.id} disabled={busy} onClick={() => act(() => api("/api/tasks/" + t.id + "/depart", { method: "POST", body: { requestId: rid() } }), "已登记出发")}>登记出发</button> : null}
                      {isMine && t.status === "DEPARTED" ? (
                        <div>
                          <div className="row">
                            <input aria-label="核对数量" type="number" min={0} max={20} data-testid={"check-qty-" + t.id} value={chk.checkedQty} onChange={(e) => setChk({ checkedQty: e.target.value })} style={{ width: 80 }} />
                            <select aria-label="核对成色" data-testid={"check-cond-" + t.id} value={chk.checkedCondition} onChange={(e) => setChk({ checkedCondition: e.target.value })} style={{ width: 130 }}>
                              <option value="NEW">全新</option><option value="GOOD">成色良好</option><option value="FAIR">有使用痕迹</option>
                            </select>
                          </div>
                          <input aria-label="异常说明" data-testid={"check-note-" + t.id} value={chk.anomalyNote} onChange={(e) => setChk({ anomalyNote: e.target.value })} style={{ marginTop: 6 }} />
                          <button type="button" style={{ marginTop: 6 }} data-testid={"check-submit-" + t.id} disabled={busy} onClick={() => act(() => api("/api/tasks/" + t.id + "/check", { method: "POST", body: { checkedQty: Number(chk.checkedQty), checkedCondition: chk.checkedCondition, anomalyNote: chk.anomalyNote, requestId: rid() } }), "到场核对已记录")}>记录核对</button>
                        </div>
                      ) : null}
                      {user && user.role === "resident" && t.status === "DEPARTED" && t.check ? (
                        <button type="button" data-testid={"confirm-handover-" + t.id} disabled={busy} onClick={() => act(() => api("/api/tasks/" + t.id + "/confirm", { method: "POST", body: { requestId: rid() } }), "已确认交接并生成快照")}>确认交接</button>
                      ) : null}
                      {user && user.role === "dispatcher" && t.status === "DEPARTED" ? (
                        <div>
                          <input aria-label="退件原因" data-testid={"return-reason-" + t.id} value={returnReasons[t.id] || ""} onChange={(e) => setReturnReasons(Object.assign({}, returnReasons, { [t.id]: e.target.value }))} />
                          <button type="button" className="danger" style={{ marginTop: 6 }} data-testid={"return-submit-" + t.id} disabled={busy} onClick={() => act(() => api("/api/tasks/" + t.id + "/return", { method: "POST", body: { reason: returnReasons[t.id] || "", requestId: rid() } }), "已登记退件")}>登记退件</button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <tr><td colSpan={7} className="muted">暂无任务。</td></tr> : null}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
