import "server-only";
import type { drive_v3 } from "googleapis";
import { baseName, listZip, readEntry, type RangeReader, type ZipEntry } from "./zip";
import { telegramPhotoUrl } from "./telegram";

/** معرفات اصطناعية للوثائق القادمة من قنوات التواصل: wa:<zip>:<ملف> و tg:<قناة/منشور> */
export const isSocial = (id: string) => /^(wa|tg):/.test(id);

export function driveRange(drive: drive_v3.Drive, fileId: string): RangeReader {
  return async (a, b) => {
    const r = await drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer", headers: { Range: `bytes=${a}-${b}` } });
    return Buffer.from(r.data as ArrayBuffer);
  };
}

const zipCache = new Map<string, { at: number; entries: ZipEntry[] }>();
export async function zipEntries(drive: drive_v3.Drive, zipId: string) {
  const hit = zipCache.get(zipId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.entries;
  const meta = await drive.files.get({ fileId: zipId, fields: "size", supportsAllDrives: true });
  const entries = await listZip(driveRange(drive, zipId), Number(meta.data.size));
  zipCache.set(zipId, { at: Date.now(), entries });
  return entries;
}

/** محتوى الوثيقة أيا كان مصدرها */
export async function fetchDocBytes(drive: drive_v3.Drive, driveFileId: string, mime: string, exportMime?: string): Promise<Buffer> {
  if (driveFileId.startsWith("wa:")) {
    const [, zipId, ...rest] = driveFileId.split(":");
    const name = rest.join(":");
    const e = (await zipEntries(drive, zipId)).find((x) => x.name === name || baseName(x.name) === name);
    if (!e) throw new Error("الملف غير موجود داخل ملف المحادثة");
    return readEntry(driveRange(drive, zipId), e);
  }
  if (driveFileId.startsWith("tg:")) {
    const post = driveFileId.slice(3).replace(/#.*$/, "");
    const url = await telegramPhotoUrl(post);
    if (!url) throw new Error("تعذر جلب صورة المنشور من تلجرام");
    const r = await fetch(url);
    if (!r.ok) throw new Error(`تلجرام HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  const r = mime.startsWith("application/vnd.google-apps.")
    ? await drive.files.export({ fileId: driveFileId, mimeType: exportMime ?? "application/pdf" }, { responseType: "arraybuffer" })
    : await drive.files.get({ fileId: driveFileId, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
  return Buffer.from(r.data as ArrayBuffer);
}
