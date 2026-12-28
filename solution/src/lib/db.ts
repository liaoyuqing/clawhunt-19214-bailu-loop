import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";
import { seedDatabase } from "./seed";

const g = globalThis as any;

export function dataDir(): string { return process.env.BAILU_DATA_DIR || path.join(process.cwd(), "data"); }
export function uploadsDir(): string { return path.join(dataDir(), "uploads"); }

export function getDb(): any {
  if (g.__bailuDb) return g.__bailuDb;
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(uploadsDir(), { recursive: true });
  const db = new DatabaseSync(path.join(dir, "app.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(SCHEMA_SQL);
  const row = db.prepare("SELECT COUNT(*) AS n FROM sites").get() as any;
  if (!row || row.n === 0) {
    db.exec("BEGIN IMMEDIATE");
    try { seedDatabase(db); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
  }
  g.__bailuDb = db;
  return db;
}

export function resetDbForTests() {
  if (g.__bailuDb) { try { g.__bailuDb.close(); } catch (e) {} g.__bailuDb = null; }
  const dir = dataDir();
  for (const name of ["app.db", "app.db-wal", "app.db-shm"]) { const p = path.join(dir, name); if (fs.existsSync(p)) fs.rmSync(p); }
}
