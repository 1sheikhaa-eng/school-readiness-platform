import { inflateRawSync } from "node:zlib";

/** قارئ ZIP بقراءات نطاقية: لا يُنزَّل الملف كاملا، بل الفهرس ثم كل ملف عند الحاجة */
export type RangeReader = (start: number, endInclusive: number) => Promise<Buffer>;

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

export async function listZip(read: RangeReader, totalSize: number): Promise<ZipEntry[]> {
  const tailLen = Math.min(totalSize, 66_000);
  const tail = await read(totalSize - tailLen, totalSize - 1);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("ليس ملف ZIP صالحا");
  let count = tail.readUInt16LE(eocd + 10);
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);
  // ZIP64
  if (cdOffset === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && tail.readUInt32LE(loc) === 0x07064b50) {
      const z64off = Number(tail.readBigUInt64LE(loc + 8));
      const z = await read(z64off, z64off + 55);
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOffset = Number(z.readBigUInt64LE(48));
    }
  }
  const cd = await read(cdOffset, cdOffset + cdSize - 1);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.length; n++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const method = cd.readUInt16LE(p + 10);
    let comp = cd.readUInt32LE(p + 20);
    let size = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    let local = cd.readUInt32LE(p + 42);
    const name = cd.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    // حقول ZIP64 الإضافية
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cd.readUInt16LE(e), len = cd.readUInt16LE(e + 2);
      if (id === 1) {
        let q = e + 4;
        if (size === 0xffffffff) { size = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (comp === 0xffffffff) { comp = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (local === 0xffffffff) { local = Number(cd.readBigUInt64LE(q)); }
      }
      e += 4 + len;
    }
    if (!name.endsWith("/")) out.push({ name, method, compressedSize: comp, size, localOffset: local });
    p = eEnd + commentLen;
  }
  return out;
}

export async function readEntry(read: RangeReader, e: ZipEntry): Promise<Buffer> {
  const head = await read(e.localOffset, e.localOffset + 29);
  if (head.readUInt32LE(0) !== 0x04034b50) throw new Error("ترويسة ملف غير صالحة");
  const start = e.localOffset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (!e.compressedSize) return Buffer.alloc(0);
  const data = await read(start, start + e.compressedSize - 1);
  if (e.method === 0) return data;
  if (e.method === 8) return inflateRawSync(data);
  throw new Error(`طريقة ضغط غير مدعومة (${e.method})`);
}

export const baseName = (n: string) => n.split("/").pop() ?? n;
