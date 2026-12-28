import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { ApiError, newId, nowIso, sha256Bytes } from "./http";
import { uploadsDir } from "./db";

export const MAX_PHOTOS_PER_OWNER = 3;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MIN_PHOTO_SIDE = 64;
export const MAX_PHOTO_SIDE = 6000;

export type UploadFile = { name: string; mime: string; buffer: Buffer };

export function sniffImage(buf: Buffer): "jpeg" | "png" | "webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export async function preparePhoto(file: UploadFile) {
  const buf = file && file.buffer ? file.buffer : Buffer.alloc(0);
  if (!buf.length) throw new ApiError(422, "PHOTO_TYPE", "照片内容为空");
  if (buf.length > MAX_PHOTO_BYTES) throw new ApiError(413, "PHOTO_TOO_LARGE", "单张照片不得超过 5MB");
  if (!sniffImage(buf)) throw new ApiError(422, "PHOTO_TYPE", "仅接受 JPEG、PNG 或 WebP 照片");
  let meta: any;
  try {
    meta = await sharp(buf, { failOn: "error" }).metadata();
  } catch (e) {
    throw new ApiError(422, "PHOTO_DECODE", "照片无法解码");
  }
  if (!meta.width || !meta.height || meta.width < MIN_PHOTO_SIDE || meta.height < MIN_PHOTO_SIDE) {
    throw new ApiError(422, "PHOTO_DIMENSIONS", "照片尺寸须不小于 64×64");
  }
  if (meta.width > MAX_PHOTO_SIDE || meta.height > MAX_PHOTO_SIDE) {
    throw new ApiError(422, "PHOTO_DIMENSIONS", "照片尺寸须不大于 6000×6000");
  }
  // 重新编码为 WebP，不携带任何元数据；按 EXIF 方向自动旋正
  const pipeline = sharp(buf, { failOn: "error" }).rotate().withMetadata();
  const main = await pipeline.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const thumb = await pipeline.clone().resize({ width: 320, height: 320, fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
  const mainMeta = await sharp(main).metadata();
  return { main, thumb, width: mainMeta.width || meta.width, height: mainMeta.height || meta.height, mime: "image/webp" };
}

export function storePhoto(db: any, prepared: any, ownerType: string, ownerId: string) {
  const id = newId("PH");
  const dir = path.join(uploadsDir(), ownerType, ownerId);
  fs.mkdirSync(dir, { recursive: true });
  const mainRel = path.posix.join("uploads", ownerType, ownerId, id + "_main.webp");
  const thumbRel = path.posix.join("uploads", ownerType, ownerId, id + "_thumb.webp");
  fs.writeFileSync(path.join(uploadsDir(), ownerType, ownerId, id + "_main.webp"), prepared.main);
  fs.writeFileSync(path.join(uploadsDir(), ownerType, ownerId, id + "_thumb.webp"), prepared.thumb);
  const sha = sha256Bytes(prepared.main);
  const createdAt = nowIso();
  db.prepare("INSERT INTO photos (id, owner_type, owner_id, main_path, thumb_path, mime, width, height, bytes, sha256, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(id, ownerType, ownerId, mainRel, thumbRel, prepared.mime, prepared.width, prepared.height, prepared.main.length, sha, createdAt);
  return db.prepare("SELECT * FROM photos WHERE id = ?").get(id) as any;
}

export function photoFilePath(rel: string): string {
  // 只允许读取 uploads 目录下的相对路径
  if (typeof rel !== "string" || rel.includes("..") || rel.startsWith("/") || rel.startsWith("\\")) throw new ApiError(404, "PHOTO_NOT_FOUND", "照片不存在");
  return path.join(uploadsDir(), rel.split("/").slice(1).join(path.sep));
}