import { createHash } from "node:crypto";

export class ApiError extends Error {
  status: number; code: string; details: any; audited: boolean;
  constructor(status: number, code: string, message: string, details?: any) {
    super(message);
    this.status = status; this.code = code; this.details = details; this.audited = false;
  }
}

export function jsonResponse(body: any, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: Object.assign({ "cache-control": "no-store" }, headers || {}) });
}

export function okBody(data?: any, status = 200): { status: number; body: any } {
  return { status, body: Object.assign({ ok: true }, data || {}) };
}

export function failBody(status: number, code: string, message: string, details?: any) {
  return jsonResponse({ ok: false, error: { code, message, details: details === undefined ? null : details } }, status);
}

export function newId(prefix: string): string {
  const raw = globalThis.crypto.randomUUID().replace(/-/g, "");
  return prefix + "_" + raw.slice(0, 14);
}

export function nowIso(): string { return new Date().toISOString(); }

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function sha256Bytes(buf: Buffer | Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}
