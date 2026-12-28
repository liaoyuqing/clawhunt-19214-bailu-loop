import { getDb } from "../../lib/db";
import { signIn } from "./actions";

export const dynamic = "force-dynamic";

const GROUPS: [string, string, string][] = [
  ["resident", "居民", "登记本人旧物、预约取件、发起置换、查看积分与争议"],
  ["registrar", "登记员", "受理验收、追加修订单、匹配接收方与验收发分"],
  ["dispatcher", "调度员", "确认派单、登记出发与退件"],
  ["picker", "取件员", "查看本人任务、到场核对与交接"],
  ["receiver", "接收方", "确认本人单据签收、提出差异"],
  ["supervisor", "主管", "裁定争议、复核调整单、管理规则与角色"],
];

export default async function LoginPage() {
  const db = getDb();
  const users = db.prepare("SELECT id, name, role, site_id FROM users WHERE active = 1").all() as any[];
  const sites = db.prepare("SELECT id, name FROM sites").all() as any[];
  const siteName: Record<string, string> = {};
  for (const s of sites) siteName[s.id] = s.name;
  const byRole: Record<string, any[]> = {};
  for (const u of users) { (byRole[u.role] = byRole[u.role] || []).push(u); }
  return (
    <main className="login-page">
      <div className="panel">
        <h1>白鹭 · 社区旧物循环站（合成演练环境）</h1>
        <p className="lead">全部人物、站点与物品均为虚构合成数据。选择任意合成身份即可登录，不设密码，不采集真实个人信息。</p>
        <form action={signIn} data-testid="login-form">
          {GROUPS.map(([role, label, desc]) => (
            <section key={role} className="card">
              <h2>{label} <span className="muted" style={{ fontWeight: 400 }}>{desc}</span></h2>
              <div className="idents">
                {(byRole[role] || []).map((u) => (
                  <button key={u.id} type="submit" name="userId" value={u.id} data-testid={"login-" + u.id}>
                    {u.name}<span style={{ fontSize: 12, opacity: 0.8 }}>{u.site_id ? "（" + (siteName[u.site_id] || u.site_id) + "）" : ""}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </form>
      </div>
    </main>
  );
}
