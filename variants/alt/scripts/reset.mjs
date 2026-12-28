import fs from "node:fs";
import path from "node:path";
const dir = process.env.BAILU_DATA_DIR || path.join(process.cwd(), "data");
for (const name of ["app.db", "app.db-wal", "app.db-shm"]) {
  const p = path.join(dir, name);
  if (fs.existsSync(p)) fs.rmSync(p);
}
console.log("data reset: " + dir);
