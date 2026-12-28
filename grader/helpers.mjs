// 独立黑盒验收器公共设施：只通过 HTTP、合成身份 Cookie、合成图片访问被测应用。
import sharp from "sharp";

export const BASE = process.env.GRADER_BASE_URL || "";

export function assert(cond, msg) { if (!cond) throw new Error("断言失败：" + msg); }
export function unique(prefix = "x") { return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }

export function createClient() {
  const jar = {};
  async function call(who, method, path, body, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (who && who !== "anon" && jar[who]) headers.cookie = jar[who];
    let payload;
    if (body !== undefined && body !== null) {
      if (body instanceof FormData) payload = body;
      else { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    }
    const res = await fetch(BASE + path, { method, headers, body: payload });
    const setc = res.headers.get("set-cookie");
    if (setc && who && who !== "anon") jar[who] = setc.split(";")[0];
    const ct = res.headers.get("content-type") || "";
    let parsed = null, bytes = null;
    if (ct.includes("application/json")) parsed = await res.json();
    else { bytes = Buffer.from(await res.arrayBuffer()); parsed = bytes; }
    return { status: res.status, body: parsed, bytes, headers: res.headers };
  }
  async function login(who, userId) {
    const uid = userId || who;
    const r = await call(who, "POST", "/api/session", { userId: uid });
    if (r.status !== 200) throw new Error("合成身份登录失败 " + uid + " 状态 " + r.status);
    return r.body.user;
  }
  return { call, login, jar };
}

export async function getMeta(api) {
  const r = await api.call("anon", "GET", "/api/meta");
  if (r.status !== 200 || !r.body || !r.body.ok) throw new Error("读取元数据失败 " + r.status);
  return r.body;
}

let slotCursor = 0;
export function resetSlotCursor() { slotCursor = 0; }
export function nextSlot(meta) {
  // 统一从「明天」以外的最后一天（meta.slots[2]）顺延取时段，避免不同测试文件的取件员占用冲突
  const idx = slotCursor++;
  const day = meta.slots[2] || meta.slots[meta.slots.length - 1];
  const slot = day.slots[idx % 24];
  return { start: slot.start, end: slot.end, date: day.date };
}
export function slotAt(meta, dayIndex, slotIndex) {
  const slot = meta.slots[dayIndex].slots[slotIndex];
  return { start: slot.start, end: slot.end, date: meta.slots[dayIndex].date };
}

export function expectedDelta(rule, categoryId, condition, qty) {
  return Math.floor((Number(rule.categoryBase[categoryId]) * qty * Number(rule.conditionFactors[condition])) / 100);
}

export async function makeJpeg(w = 640, h = 480, opts = {}) {
  const s = sharp({ create: { width: w, height: h, channels: 3, background: opts.color || "#7fa89a" } }).jpeg({ quality: 85 });
  return opts.orientation ? s.withMetadata({ orientation: opts.orientation }).toBuffer() : s.toBuffer();
}
export async function makeWebp(w = 64, h = 64) {
  return sharp({ create: { width: w, height: h, channels: 3, background: "#6a9fb5" } }).webp().toBuffer();
}
export async function makePng(w = 320, h = 240) {
  return sharp({ create: { width: w, height: h, channels: 3, background: "#c9a27a" } }).png().toBuffer();
}
export async function imageMeta(buf) { return sharp(buf).metadata(); }

export function assertError(r, status, code, label) {
  const where = label || "";
  if (r.status !== status) throw new Error(where + " 期望 HTTP " + status + "，实际 " + r.status + "：" + JSON.stringify(r.body).slice(0, 200));
  const c = r.body && r.body.error ? r.body.error.code : null;
  if (code && c !== code) throw new Error(where + " 期望错误码 " + code + "，实际 " + c + "：" + JSON.stringify(r.body).slice(0, 200));
}