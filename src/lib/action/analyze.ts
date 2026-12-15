import { normalizeText, tokens } from "../text/normalize";

/**
 * محلل النواقص الصارم: يفحص كل شاهد مربوط بالمؤشر، ثم يحكم على المؤشر.
 * القاعدة: لا يُحتسب إلا الشاهد المعتمد الخاص بمدرستنا والحديث وغير المكرر.
 */

export interface EvidenceFact {
  id: string;
  documentId: string;
  docName: string;
  status: string;            // workflow_status
  classification: string;    // evidence_class
  quality: (number | null)[];
  evidenceDate: string | null;
  docDate: string | null;    // آخر تعديل للملف
  duplicate: boolean;
  wordCount: number;
  isImage: boolean;
  text: string;              // نص مطبّع (قد يكون مقتطعا)
}

export interface AnalyzeContext {
  schoolWords: string[];     // كلمات مميزة من اسم المدرسة (مطبّعة)
  staffNames: string[];      // أسماء منسوبات (مطبّعة)
  yearStart: string;         // بداية العام الدراسي الحالي ISO
  yearMarkers: string[];     // مثل 1448، 2026
}

export type EvidenceVerdict = "strong" | "weak" | "pending" | "rejected";
export interface EvidenceCheck { id: string; documentId: string; docName: string; verdict: EvidenceVerdict; reasons: string[]; isPlan: boolean; planMissing: string[] }

const BAD_CLASS: Record<string, string> = {
  insufficient: "صُنّف غير كاف",
  duplicate: "مكرر",
  contradictory: "متعارض مع بيانات أخرى",
  outdated: "قديم أو خارج النطاق الزمني",
  unrelated: "غير مرتبط بالمؤشر",
  unverifiable: "يتعذر التحقق منه",
};

const PLAN_WORDS = ["خطه", "برنامج زمني", "الخطه"].map(normalizeText);
/** عناصر الخطة الحقيقية: خطة بلا تشخيص ولا مسؤول ولا مؤشر قياس هي نسخة نموذج لا خطة */
export const PLAN_ELEMENTS: { label: string; any: string[] }[] = [
  { label: "تشخيص الواقع أو خط الأساس", any: ["تشخيص", "خط الاساس", "الواقع", "نتائج", "تحليل", "احتياج"] },
  { label: "أهداف", any: ["هدف", "اهداف", "الاهداف"] },
  { label: "مؤشرات قياس أو مستهدفات", any: ["مؤشر", "مؤشرات", "مستهدف", "نسبه", "قياس"] },
  { label: "جدول زمني", any: ["زمن", "الزمني", "تاريخ", "الاسبوع", "الشهر", "الفتره", "موعد"] },
  { label: "المسؤولة عن التنفيذ", any: ["مسؤول", "المسؤوله", "المنفذ", "المنفذه", "التنفيذ"] },
  { label: "متابعة وتقويم", any: ["متابعه", "تقويم", "تقييم", "تقرير"] },
].map((e) => ({ ...e, any: e.any.map(normalizeText) }));

export function planMissing(text: string) {
  return PLAN_ELEMENTS.filter((e) => !e.any.some((w) => text.includes(w))).map((e) => e.label);
}

/** كم تفصيلا يربط الوثيقة بمدرستنا؟ (اسم المدرسة، أسماء المنسوبات، العام، أرقام، صفوف) */
export function specificity(text: string, ctx: AnalyzeContext) {
  let s = 0;
  if (ctx.schoolWords.some((w) => text.includes(w))) s++;
  if (ctx.staffNames.some((n) => n.length > 5 && text.includes(n))) s++;
  if (ctx.yearMarkers.some((y) => text.includes(y))) s++;
  if ((text.match(/\d+/g) ?? []).length >= 5) s++;
  if (/الصف|شعبه|فصل \d|الاول المتوسط|الثاني المتوسط|الثالث المتوسط|الاول الثانوي|الثاني الثانوي|الثالث الثانوي/.test(text)) s++;
  return s;
}

export function checkEvidence(e: EvidenceFact, ctx: AnalyzeContext): EvidenceCheck {
  const reasons: string[] = [];
  const name = normalizeText(e.docName);
  const isPlan = PLAN_WORDS.some((w) => name.includes(w)) || (e.text.slice(0, 400).includes("خطه") && e.wordCount > 150);
  const missing = isPlan && e.wordCount > 0 ? planMissing(e.text) : [];
  const base = { id: e.id, documentId: e.documentId, docName: e.docName, isPlan, planMissing: missing };

  if (BAD_CLASS[e.classification]) return { ...base, verdict: "rejected", reasons: [BAD_CLASS[e.classification]] };
  if (e.duplicate) return { ...base, verdict: "rejected", reasons: ["نسخة مكررة من ملف آخر"] };
  const date = e.evidenceDate ?? e.docDate;
  if (date && date < ctx.yearStart) reasons.push("من عام سابق");

  const textual = !e.isImage && e.wordCount > 0;
  const spec = textual ? specificity(e.text, ctx) : 2;
  if (textual && e.wordCount >= 120 && spec === 0) {
    return { ...base, verdict: "rejected", reasons: ["عام لا يخص مدرستنا: لا اسم للمدرسة ولا منسوبات ولا أرقام ولا العام الحالي (يبدو منسوخا من نموذج جاهز)"] };
  }
  if (reasons.length) return { ...base, verdict: "rejected", reasons };
  if (e.status !== "approved") return { ...base, verdict: "pending", reasons: ["بانتظار المراجعة والاعتماد"] };

  if (textual && e.wordCount < 40) reasons.push("محتوى قليل جدا");
  if (textual && spec <= 1) reasons.push("تفاصيل مدرستنا فيه قليلة");
  if (["needs_completion", "partially_accepted"].includes(e.classification)) reasons.push("مصنف: يحتاج إلى استكمال");
  const q = e.quality.filter((x): x is number => x !== null);
  if (q.length >= 3 && q.reduce((a, b) => a + b, 0) / q.length < 2) reasons.push("درجات الجودة منخفضة");
  if (isPlan && missing.length >= 2) reasons.push(`خطة ناقصة العناصر: ${missing.join("، ")}`);
  return { ...base, verdict: reasons.length ? "weak" : "strong", reasons };
}

/** الكلمات المميزة لممارسة (لمطابقتها مع نصوص الشواهد) */
const GENERIC = new Set(
  ["وجود", "المدرسه", "مدرسه", "المتعلمين", "المتعلم", "الطلاب", "واضحه", "واضح", "خطه", "تحديد", "توفر", "توفير", "تقوم", "منسوبي", "برامج", "انشطه", "مثل", "بشكل", "خلال", "وفق", "لدي", "يتم", "تعزيز", "تفعيل", "دوري", "معتمده"].map(normalizeText),
);
export function practiceKeys(practice: string) {
  const main = practice.split(/[(:،]/)[0];
  return [...new Set(tokens(main).filter((t) => t.length > 3 && !GENERIC.has(t)))].sort((a, b) => b.length - a.length).slice(0, 3);
}
export function practiceCovered(practice: string, texts: string[]) {
  const k = practiceKeys(practice);
  if (!k.length) return true;
  const need = Math.min(2, k.length);
  return texts.some((t) => k.filter((x) => t.includes(x)).length >= need);
}

export type Level = "missing" | "weak" | "needs_support" | "solid";
export const LEVELS: Record<Level, { label: string; tone: "bad" | "warn" | "info" | "good"; order: number }> = {
  missing: { label: "ناقص", tone: "bad", order: 0 },
  weak: { label: "ضعيف", tone: "warn", order: 1 },
  needs_support: { label: "يحتاج دعما أقوى", tone: "info", order: 2 },
  solid: { label: "مكتمل", tone: "good", order: 3 },
};

export interface IndicatorInput {
  code: string;
  text: string;
  isCritical: boolean;
  practices: string[];
  evidence: EvidenceFact[];
  acceptedForms: number;     // نماذج مقبولة مرتبطة بالمؤشر لم تُرفع بعد شاهدا
}

export interface IndicatorAnalysis {
  code: string;
  text: string;
  isCritical: boolean;
  level: Level;
  counts: Record<EvidenceVerdict, number>;
  checks: EvidenceCheck[];
  uncovered: string[];
  coverage: number;          // نسبة الممارسات المغطاة بشواهد مقبولة
  reasons: string[];
  weakPlans: EvidenceCheck[];
  hasStrongPlan: boolean;
}

export function analyzeIndicator(ind: IndicatorInput, ctx: AnalyzeContext): IndicatorAnalysis {
  const checks = ind.evidence.map((e) => checkEvidence(e, ctx));
  const counts = { strong: 0, weak: 0, pending: 0, rejected: 0 } as Record<EvidenceVerdict, number>;
  for (const c of checks) counts[c.verdict]++;
  const usable = new Set(checks.filter((c) => c.verdict === "strong" || c.verdict === "weak").map((c) => c.id));
  const texts = ind.evidence.filter((e) => usable.has(e.id)).map((e) => `${normalizeText(e.docName)} ${e.text}`);
  const uncovered = ind.practices.filter((p) => !practiceCovered(p, texts));
  const coverage = ind.practices.length ? (ind.practices.length - uncovered.length) / ind.practices.length : usable.size ? 1 : 0;
  const strongDocs = new Set(checks.filter((c) => c.verdict === "strong").map((c) => c.documentId)).size;

  const reasons: string[] = [];
  let level: Level;
  if (counts.strong + counts.weak === 0) {
    level = "missing";
    if (counts.pending) reasons.push(`${counts.pending} شاهد لم يُعتمد بعد`);
    if (counts.rejected) reasons.push(`${counts.rejected} شاهد مرفوض (مكرر أو قديم أو عام)`);
    if (!counts.pending && !counts.rejected) reasons.push("لا يوجد أي شاهد مربوط");
  } else if (counts.strong === 0) {
    level = "weak";
    reasons.push("كل الشواهد المعتمدة ضعيفة");
  } else if (strongDocs < 2 || coverage < 0.6) {
    level = "needs_support";
    if (strongDocs < 2) reasons.push("شاهد قوي واحد فقط، والمقيّم يحتاج تعدد المصادر");
    if (coverage < 0.6) reasons.push(`الشواهد تغطي ${Math.round(coverage * 100)}% فقط من الممارسات المطلوبة`);
  } else {
    level = "solid";
  }
  if (ind.isCritical && level !== "solid") reasons.unshift("مؤشر حرج (سلامة أو حماية أو امتثال)");
  if (ind.acceptedForms) reasons.push(`${ind.acceptedForms} نموذج مقبول لم يُرفع بعد شاهدا`);

  const plans = checks.filter((c) => c.isPlan);
  return {
    code: ind.code, text: ind.text, isCritical: ind.isCritical, level, counts, checks, uncovered, coverage, reasons,
    weakPlans: plans.filter((c) => c.verdict !== "strong"),
    hasStrongPlan: plans.some((c) => c.verdict === "strong"),
  };
}
