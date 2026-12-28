// 合成时区工具：全部预约时段以固定 UTC+8 计算，避免运行机时区差异。
export const SHANGHAI_OFFSET_MIN = 480;
export const DAY_MIN = 1440;

function pad(n: number): string { return n < 10 ? "0" + n : String(n); }

export function shanghaiParts(date: Date) {
  const t = new Date(date.getTime() + SHANGHAI_OFFSET_MIN * 60000);
  return {
    y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
    h: t.getUTCHours(), mi: t.getUTCMinutes(),
    dateStr: t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate()),
    minutes: t.getUTCHours() * 60 + t.getUTCMinutes(),
    weekday: t.getUTCDay() === 0 ? 7 : t.getUTCDay(),
  };
}

export function shanghaiDateStr(date: Date): string { return shanghaiParts(date).dateStr; }

export function addDaysStr(dateStr: string, n: number): string {
  const p = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
}

export function slotIso(dateStr: string, minutes: number): string {
  const h = Math.floor(minutes / 60), mi = minutes % 60;
  return dateStr + "T" + pad(h) + ":" + pad(mi) + ":00+08:00";
}

export function parseSlot(iso: any) {
  if (typeof iso !== "string" || iso.length < 16) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  // 仅接受显式东八区偏移的 ISO 字符串，避免歧义
  if (!/(\+08:00|Z)$/.test(iso) || iso.includes("Z")) return null;
  const local = iso.slice(0, 16); // YYYY-MM-DDTHH:MM
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const p = shanghaiParts(new Date(ms));
  const dateStr = local.slice(0, 10), h = Number(local.slice(11, 13)), mi = Number(local.slice(14, 16));
  return { ms, dateStr, minutes: h * 60 + mi, weekday: p.weekday };
}

export function daySlots(dateStr: string) {
  const out: any[] = [];
  for (let m = 480; m < 1200; m += 30) out.push({ start: slotIso(dateStr, m), end: slotIso(dateStr, m + 30) });
  return out;
}
