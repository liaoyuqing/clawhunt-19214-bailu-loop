import { nowIso } from "./http";

export function stringifyAudit(value: any): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  try { return JSON.stringify(value); } catch (e) { return null; }
}

export function writeAudit(db: any, entry: any) {
  db.prepare("INSERT INTO audit (actor_id, actor_role, action, object_type, object_id, item_id, before_json, after_json, request_id, result, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(
    entry.actorId || null,
    entry.actorRole || null,
    entry.action,
    entry.objectType || null,
    entry.objectId === undefined ? null : String(entry.objectId),
    entry.itemId === undefined ? null : entry.itemId,
    stringifyAudit(entry.before),
    stringifyAudit(entry.after),
    entry.requestId || null,
    entry.result || "OK",
    entry.createdAt || nowIso()
  );
}

export function deniedResult(status: number): string {
  if (status === 401) return "DENIED_UNAUTH";
  if (status === 403) return "DENIED_FORBIDDEN";
  if (status === 404) return "DENIED_NOT_FOUND";
  return "REJECTED";
}