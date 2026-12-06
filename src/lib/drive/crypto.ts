import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** تشفير رموز OAuth قبل حفظها (AES-256-GCM). المفتاح في TOKEN_ENCRYPTION_KEY بصيغة base64 (32 بايت). */
function key(): Buffer {
  const k = process.env.TOKEN_ENCRYPTION_KEY;
  if (!k) throw new Error("TOKEN_ENCRYPTION_KEY غير مضبوط");
  const buf = Buffer.from(k, "base64");
  if (buf.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY يجب أن يكون 32 بايت بصيغة base64");
  return buf;
}

export function encryptSecret(plain: string, k: Buffer = key()): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decryptSecret(payload: string, k: Buffer = key()): string {
  const [v, iv, tag, data] = payload.split(".");
  if (v !== "v1") throw new Error("صيغة تشفير غير معروفة");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
