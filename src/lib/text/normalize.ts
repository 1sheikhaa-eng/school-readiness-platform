import { createHash } from "node:crypto";

/** تطبيع النص العربي والإنجليزي للمقارنة والبحث (لا يُستخدم للعرض) */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[ً-ٰٟۖ-ۭ]/g, "") // التشكيل
    .replace(/ـ/g, "") // التطويل
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(
  (
    "في من على الى إلى عن مع هذا هذه ذلك التي الذي الذين ما لا لم لن ان أن إن او أو ثم كل قد كان كانت يكون تم " +
    "و ب ل ك the a an of to in on for and or is are be by with as at from this that it"
  )
    .split(" ")
    .map(normalizeText),
);

export function tokens(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t))
    // إزالة "ال" التعريف للمطابقة
    .map((t) => (t.startsWith("ال") && t.length > 4 ? t.slice(2) : t));
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function hash64(s: string): bigint {
  const h = createHash("md5").update(s).digest();
  return h.readBigUInt64BE(0);
}

/** بصمة SimHash بطول 64 بت على مقاطع من 3 كلمات لكشف التشابه في المحتوى */
export function simhash(text: string): string {
  const toks = tokens(text);
  if (toks.length === 0) return "0".repeat(16);
  const shingles: string[] = [];
  for (let i = 0; i < Math.max(1, toks.length - 2); i++) shingles.push(toks.slice(i, i + 3).join(" "));
  const v = new Array<number>(64).fill(0);
  for (const sh of shingles) {
    const h = hash64(sh);
    for (let b = 0; b < 64; b++) v[b] += (h >> BigInt(b)) & BigInt(1) ? 1 : -1;
  }
  let out = BigInt(0);
  for (let b = 0; b < 64; b++) if (v[b] > 0) out |= BigInt(1) << BigInt(b);
  return out.toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let n = 0;
  while (x) {
    n += Number(x & BigInt(1));
    x >>= BigInt(1);
  }
  return n;
}

export function detectLanguage(text: string): "ar" | "en" | "mixed" | "unknown" {
  const ar = (text.match(/[؀-ۿ]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  const total = ar + en;
  if (total < 20) return "unknown";
  if (ar / total > 0.8) return "ar";
  if (en / total > 0.8) return "en";
  return "mixed";
}

/**
 * درجة تقريبية لصلة نص وثيقة بنص مؤشر (اقتراح فقط، لا يُبنى عليه حكم).
 * نسبة كلمات المؤشر المميزة الموجودة في الوثيقة.
 */
export function relevanceHint(indicatorText: string, documentText: string): { score: number; matched: string[] } {
  const want = Array.from(new Set(tokens(indicatorText)));
  if (want.length === 0) return { score: 0, matched: [] };
  const have = new Set(tokens(documentText));
  const matched = want.filter((t) => have.has(t));
  return { score: Math.round((matched.length / want.length) * 100), matched };
}
