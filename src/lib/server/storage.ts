// Receipt / supporting-document storage.
// - Only JPEG, PNG, WebP and PDF are accepted, verified by file signature (magic bytes),
//   not by the extension or the browser-supplied type.
// - Files are stored under random keys and served only through an authenticated route.
// - Driver "local" writes to LOCAL_UPLOAD_DIR (outside /public). Driver "supabase" uses
//   a private Supabase Storage bucket via its REST API.
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createId } from "@/lib/id";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString() === "%PDF-" },
];

export function detectFileType(buf: Buffer) {
  return SIGNATURES.find((s) => s.test(buf)) ?? null;
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^\p{L}\p{N}. _-]/gu, "_").replace(/\s+/g, " ").slice(0, 120) || "file";
}

const driver = () => (process.env.STORAGE_DRIVER ?? "local") as "local" | "supabase";
const localDir = () => path.resolve(process.env.LOCAL_UPLOAD_DIR ?? "./uploads");

function supa() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, bucket = process.env.SUPABASE_BUCKET ?? "receipts";
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for STORAGE_DRIVER=supabase");
  return { url: url.replace(/\/$/, ""), key, bucket };
}

export async function storeFile(buf: Buffer, entityType: string): Promise<{ key: string; mime: string }> {
  if (buf.length === 0) throw new Error("The file is empty.");
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error("File is larger than 10 MB.");
  const type = detectFileType(buf);
  if (!type) throw new Error("Only JPG, PNG, WebP images or PDF files can be attached.");
  const key = `${entityType}/${new Date().toISOString().slice(0, 7)}/${createId()}.${type.ext}`;
  if (driver() === "supabase") {
    const s = supa();
    const res = await fetch(`${s.url}/storage/v1/object/${s.bucket}/${key}`, {
      method: "POST", headers: { Authorization: `Bearer ${s.key}`, "Content-Type": type.mime, "x-upsert": "false" }, body: new Uint8Array(buf),
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  } else {
    const full = path.join(localDir(), key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, buf);
  }
  return { key, mime: type.mime };
}

export async function readStoredFile(key: string): Promise<Buffer> {
  if (!/^[a-z_-]+\/\d{4}-\d{2}\/[a-z0-9]+\.(jpg|png|webp|pdf)$/.test(key)) throw new Error("Invalid key");
  if (driver() === "supabase") {
    const s = supa();
    const res = await fetch(`${s.url}/storage/v1/object/${s.bucket}/${key}`, { headers: { Authorization: `Bearer ${s.key}` } });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }
  return readFile(path.join(localDir(), key));
}

export async function deleteStoredFile(key: string) {
  try {
    if (driver() === "supabase") {
      const s = supa();
      await fetch(`${s.url}/storage/v1/object/${s.bucket}`, { method: "DELETE", headers: { Authorization: `Bearer ${s.key}`, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [key] }) });
    } else await unlink(path.join(localDir(), key));
  } catch { /* already gone */ }
}
