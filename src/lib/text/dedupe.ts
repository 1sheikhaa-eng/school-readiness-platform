import { hamming } from "./normalize";

export interface DedupeCandidate {
  id: string;
  firstSeenAt: string; // يُبقى الأقدم أصلا
  driveMd5: string | null;
  contentHash: string | null;
  simhash: string | null;
  wordCount: number;
}

export type DuplicateKind = "exact_bytes" | "exact_text" | "near_text";

/**
 * يحدد لكل وثيقة إن كانت نسخة من وثيقة أقدم.
 * - تطابق البايتات (md5 من Drive)
 * - تطابق النص بعد التطبيع
 * - تشابه قوي (SimHash بمسافة ≤ 3) للنصوص الطويلة بما يكفي
 */
export function findDuplicates(docs: DedupeCandidate[], nearThreshold = 3, minWords = 80) {
  const sorted = [...docs].sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt) || a.id.localeCompare(b.id));
  const result = new Map<string, { of: string; kind: DuplicateKind }>();
  const byMd5 = new Map<string, string>();
  const byHash = new Map<string, string>();
  const originals: DedupeCandidate[] = [];

  for (const d of sorted) {
    if (d.driveMd5 && byMd5.has(d.driveMd5)) {
      result.set(d.id, { of: byMd5.get(d.driveMd5)!, kind: "exact_bytes" });
      continue;
    }
    if (d.contentHash && d.wordCount > 0 && byHash.has(d.contentHash)) {
      result.set(d.id, { of: byHash.get(d.contentHash)!, kind: "exact_text" });
      continue;
    }
    if (d.simhash && d.wordCount >= minWords) {
      const near = originals.find(
        (o) => o.simhash && o.wordCount >= minWords && hamming(o.simhash, d.simhash!) <= nearThreshold,
      );
      if (near) {
        result.set(d.id, { of: near.id, kind: "near_text" });
        continue;
      }
    }
    if (d.driveMd5) byMd5.set(d.driveMd5, d.id);
    if (d.contentHash && d.wordCount > 0) byHash.set(d.contentHash, d.id);
    originals.push(d);
  }
  return result;
}
