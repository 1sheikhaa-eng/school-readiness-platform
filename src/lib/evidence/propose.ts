import { normalizeText, tokens } from "../text/normalize";

/**
 * محرك اقتراح الشواهد (داخلي، بلا ذكاء اصطناعي خارجي).
 * - يحدد مرحلة كل ملف (متوسط/ثانوي) من اسمه ومساره ونصه، لأن معلمة في مجلد الثانوي قد تدرّس المتوسط.
 * - يقيس صلة الملف بكل مؤشر بدلالات إجرائية داخلية + نص المؤشر ومتطلباته.
 * - يختار الأقوى لكل مؤشر مع تنويع المعلمات والمقررات والفعاليات، ولا يكرر إلا عند الحاجة.
 * الناتج اقتراحات بحالة "مسودة" تراجعها قائدة الجودة وتعتمدها، ولا يُبنى عليها حكم تلقائي.
 */

export type Stage = "middle" | "secondary";

export interface PDoc {
  id: string;
  versionId: string | null;
  rootSchoolId: string | null;
  name: string;
  path: string;
  mime: string;
  text: string; // أول جزء من النص المستخرج (قد يكون فارغا للصور)
  wordCount: number;
  modifiedAt: string | null;
  duplicateOf: string | null;
  teacherFromRoot: boolean; // المجلد الجذر مقسم حسب المعلمات
}

export interface PIndicator {
  id: string;
  code: string;
  text: string;
  requirements: { id: string; text: string }[];
}

export interface PSchool {
  id: string;
  stage: Stage | null;
}

export interface Proposal {
  documentId: string;
  nodeId: string;
  schoolId: string;
  score: number;
  teacher: string | null;
  course: string | null;
  stage: Stage | null;
  matched: string[];
  requirementIds: string[];
  why: string;
  classification: "primary_strong" | "supporting";
}

/** دلالات إجرائية داخلية لكل مؤشر (مقترحة من المنصة، ليست نصا رسميا) */
export const HINTS: Record<string, string[]> = {
  "1-1-1-1": ["خطة تشغيلية", "الخطة التشغيلية", "الخطة السنوية", "اهداف تطويرية"],
  "1-1-1-2": ["متابعة الخطة", "تقرير انجاز", "مؤشرات الاداء", "متابعة تنفيذ"],
  "1-2-1-1": ["اليوم الوطني", "يوم التاسيس", "يوم العلم", "الهوية الوطنية", "القيم الاسلامية", "قيم", "وطني", "رمضان", "الاذاعة"],
  "1-2-1-2": ["ميثاق", "اخلاقيات المهنة", "قيم المهنة", "الانضباط الوظيفي"],
  "1-2-1-3": ["الانضباط", "الغياب", "الحضور", "التاخر", "لائحة السلوك", "قواعد السلوك"],
  "1-2-1-4": ["تعزيز السلوك", "السلوك الايجابي", "تحفيز", "تكريم", "لوحة الشرف", "شهادات شكر", "شهاده شكر"],
  "1-2-1-5": ["اثراء", "اثرائي", "الخطط الاثرائية", "موهبة", "موهوب", "مسابقة", "اولمبياد", "مسابقات"],
  "1-3-1-1": ["العلاقات الايجابية", "التعاون", "فريق", "مجتمعات التعلم"],
  "1-3-1-2": ["ولي الامر", "اولياء الامور", "الاسرة", "مجلس الامهات", "تواصل مع الاسر", "اشعار"],
  "1-3-1-3": ["الشراكة المجتمعية", "المجتمع", "شراكة", "جهة خارجية", "زيارة", "مبادرة مجتمعية"],
  "1-4-1-4": ["الرخصة المهنية", "رخصة"],
  "1-4-1-5": ["النمو المهني", "التطوير المهني", "دورة", "دورات", "ورشة", "ورش", "تدريب", "حضور دورة", "برنامج تدريبي", "درس تطبيقي", "تبادل زيارات"],
  "1-4-1-6": ["التقويم الذاتي", "تقويم ذاتي"],
  "1-4-1-7": ["خطة التحسين", "خطط التحسين", "خطة تحسين"],
  "1-5-1-1": ["حقوق المتعلم", "حماية", "التنمر", "العنف"],
  "1-5-1-2": ["مناخ آمن", "الارشاد", "الدعم النفسي", "الصحة النفسية"],
  "2-1-1-1": ["حصر الضعف", "الخطط العلاجية", "خطة علاجية", "علاجي", "الفروق الفردية", "تشخيص", "صعوبات التعلم", "ذوي الاعاقة", "الموهوبات", "تكافؤ"],
  "2-1-1-2": ["توزيع المقرر", "توزيع المنهج", "تحضير", "خطة الدرس", "خطط الدروس", "اعداد الدروس", "المنهج"],
  "2-1-1-3": ["الاستراتيجيات", "استراتيجية", "استراتيجيات التدريس", "التعلم النشط", "الممارسات التدريسية", "التعلم التعاوني", "خرائط ذهنية", "العصف الذهني"],
  "2-1-1-4": ["منصة مدرستي", "التقنية", "رقمي", "رقمية", "مدرستي", "تطبيق", "قوقل", "كويز", "واجبات الكترونية", "عين"],
  "2-1-1-5": ["انشطة تطبيقية", "نشاط", "الانشطة", "مشروع", "تجربة", "عملي", "تطبيق عملي", "حياتية"],
  "2-1-1-6": ["القراءة", "قرائية", "عددية", "المهارات الاساسية", "نافس", "الطلاقة"],
  "2-1-1-7": ["التفكير", "البحث", "الابتكار", "التفكير الناقد", "حل المشكلات", "بحث علمي", "المبادرات", "مبادرة"],
  "2-1-1-8": ["المهارات العاطفية", "المهارات الاجتماعية", "العمل الجماعي", "التواصل"],
  "2-1-1-9": ["الدافعية", "تحفيز", "تعزيز", "مكافاة", "انجازات", "انجازات الطالبات", "متميزات", "شهادات"],
  "2-2-1-1": ["اختبار", "اختبارات", "تقويم تشخيصي", "اختبار قبلي", "ادوات التقويم", "ورقة عمل", "اوراق عمل", "سجل المتابعة"],
  "2-2-1-2": ["نواتج التعلم", "اختبار نهائي", "اختبارات الفترة", "تقويم ختامي", "بنك اسئلة", "معايير التقويم"],
  "2-2-1-3": ["التحصيل الدراسي", "تحليل النتائج", "تحليل نتائج", "نتائج الطالبات", "رصد الدرجات", "تحليل الاختبار", "مقارنة النتائج"],
  "2-2-1-4": ["التغذية الراجعة", "تغذية راجعة", "تقرير اداء", "اشعار ولي الامر", "متابعة التقدم", "تقارير"],
  "3-2-1-1": ["اليوم الوطني", "يوم التاسيس", "الاعتزاز", "الهوية"],
  "3-2-1-2": ["تقدير الذات", "الثقة بالنفس", "احترام الاخرين"],
  "3-2-1-3": ["الصحة", "التغذية", "الرياضة", "صحي", "النظافة الشخصية"],
  "3-2-1-4": ["تطوع", "تطوعي", "التطوع", "خدمة المجتمع"],
  "3-2-1-5": ["الالتزام بالسلوك", "الانضباط", "السلوك"],
  "3-2-1-6": ["التعلم الذاتي", "الاستقلالية", "ملف الانجاز", "بحث ذاتي"],
  "3-2-1-7": ["التنوع الثقافي", "الثقافات", "التراث"],
  "4-1-1-3": ["المعامل", "المختبر", "مصادر التعلم", "الفصول"],
  "4-1-1-4": ["المرافق", "التجهيزات", "الخدمات المساندة"],
  "4-2-1-1": ["الامن والسلامة", "السلامة", "الاخلاء", "خطة الاخلاء", "طفايات", "الدفاع المدني"],
  "4-2-1-2": ["الصيانة", "صيانة"],
  "4-2-1-3": ["النظافة", "نظافة"],
};

/** مؤشرات لا تثبتها ملفات المعلمات (نتائج اختبارات وطنية أو موارد مؤسسية) */
const SKIP_PREFIXES = ["3-1-1-", "1-4-1-1", "1-4-1-2", "1-4-1-3", "4-1-1-1", "4-1-1-2"];

const COURSES: [string, string[]][] = [
  ["الرياضيات", ["رياضيات", "الرياضيات"]],
  ["العلوم", ["علوم", "العلوم"]],
  ["الفيزياء", ["فيزياء", "الفيزياء"]],
  ["الكيمياء", ["كيمياء", "الكيمياء"]],
  ["الأحياء", ["احياء", "الاحياء"]],
  ["علوم الأرض", ["علوم الارض", "جيولوجيا"]],
  ["اللغة العربية", ["لغتي", "اللغة العربية", "لغة عربية", "الكفايات اللغوية", "نحو", "ادب"]],
  ["اللغة الإنجليزية", ["انجليزي", "الانجليزية", "english", "انقلش"]],
  ["الدراسات الاجتماعية", ["اجتماعيات", "الدراسات الاجتماعية", "تاريخ", "جغرافيا"]],
  ["الدراسات الإسلامية", ["اسلامية", "الدراسات الاسلامية", "قران", "القران", "تجويد", "توحيد", "فقه", "حديث", "تفسير"]],
  ["المهارات الرقمية", ["المهارات الرقمية", "حاسب", "الحاسب", "التقنية الرقمية", "تقنية رقمية", "برمجة"]],
  ["المهارات الحياتية", ["المهارات الحياتية", "الحياتية والاسرية", "اسرية"]],
  ["التربية الفنية", ["فنية", "التربية الفنية", "التصميم"]],
  ["التربية البدنية", ["بدنية", "التربية البدنية", "اللياقة"]],
  ["التفكير الناقد", ["التفكير الناقد"]],
  ["الإدارة والأعمال", ["ادارة اعمال", "الادارة المالية", "مبادئ الادارة"]],
];

const N = normalizeText;
const has = (hay: string, needle: string) => (` ${hay} `).includes(` ${needle} `) || (needle.includes(" ") && hay.includes(needle));

const GRADE = "(^|\\s)(اول|ثاني|ثالث|[123]) ?";
const MID_STRICT = new RegExp(`(المرحله المتوسطه|(ال)?(اول|ثاني|ثالث) (ال)?متوسط|${GRADE}م(\\s|$))`);
const SEC_STRICT = new RegExp(`(المرحله الثانويه|(ال)?(اول|ثاني|ثالث) (ال)?ثانوي|مسارات|السنه الاولي المشتركه|${GRADE}ث(\\s|$))`);

/** المرحلة من اسم الملف ومساره (دلالة قوية) ثم من نصه بأنماط صريحة فقط ("المتوسط الحسابي" لا يعني المرحلة) */
export function detectStage(meta: string, body = ""): Stage | null {
  const pick = (mid: boolean, sec: boolean): Stage | null => (mid && !sec ? "middle" : sec && !mid ? "secondary" : null);
  const m = N(meta);
  const fromMeta = pick(/متوسط/.test(m) || MID_STRICT.test(m), /ثانوي/.test(m) || SEC_STRICT.test(m));
  if (fromMeta) return fromMeta;
  const b = N(body.slice(0, 4000));
  return pick(MID_STRICT.test(b), SEC_STRICT.test(b));
}

export function detectCourse(s: string): string | null {
  const t = N(s);
  for (const [label, keys] of COURSES) if (keys.some((k) => has(t, N(k)))) return label;
  return null;
}

/** مفتاح الفعالية: يجمع الملفات التي تمثل الفعالية نفسها (صور متعددة لنشاط واحد) */
export function activityKey(d: Pick<PDoc, "name" | "path">): string {
  const base = N(d.name.replace(/\.[a-z0-9]{2,5}$/i, ""))
    .replace(/(^|\s)(img|image|whatsapp|صوره|photo|screenshot|scan|pxl|dsc|jpg|jpeg|png|heic)(?=\s|$)/g, " ")
    .replace(/\d+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const folder = N(d.path.split("/").slice(-1)[0] ?? "");
  // أسماء الصور العامة لا تميز الفعالية: يُكتفى بالمجلد الأخير
  return base.length >= 4 ? `${folder}|${base}` : `${folder}|*`;
}

export function teacherOf(d: Pick<PDoc, "path" | "teacherFromRoot">): string | null {
  if (!d.teacherFromRoot) return null;
  const first = d.path.split("/")[0]?.trim();
  return first ? first.replace(/^[أا]\s*\.\s*/, "").replace(/[✨]/gu, "").trim() || null : null;
}

interface Scored {
  doc: PDoc;
  score: number;
  matched: string[];
  reqIds: string[];
}

function scoreDoc(doc: PDoc, ind: PIndicator, hints: string[], indTokens: Set<string>): Scored | null {
  const meta = N(`${doc.path} ${doc.name}`);
  const body = N(doc.text);
  let score = 0;
  const matched: string[] = [];
  for (const h of hints) {
    const k = N(h);
    if (!k) continue;
    if (has(meta, k)) {
      score += k.includes(" ") ? 6 : 4;
      matched.push(h);
    } else if (body && has(body, k)) {
      score += k.includes(" ") ? 3 : 1.5;
      matched.push(h);
    }
  }
  // صلة عامة بنص المؤشر (أضعف من الدلالات المباشرة)
  if (body) {
    const bt = new Set(tokens(doc.text.slice(0, 20000)));
    let overlap = 0;
    for (const t of indTokens) if (bt.has(t)) overlap++;
    score += Math.min(3, overlap * 0.5);
  }
  if (score < 4) return null;

  // قوة الشاهد: نص قابل للتحقق، حداثة، ليس مكررا
  if (doc.wordCount >= 40) score *= 1.3;
  else if (doc.mime.startsWith("image/")) score *= 0.85;
  if (doc.modifiedAt) {
    const y = new Date(doc.modifiedAt).getTime();
    if (y >= Date.parse("2025-08-01")) score *= 1.15;
    else if (y < Date.parse("2024-08-01")) score *= 0.8;
  }
  const reqIds = ind.requirements
    .filter((r) => {
      const rt = new Set(tokens(r.text));
      return matched.some((m) => tokens(m).some((t) => rt.has(t)));
    })
    .map((r) => r.id);
  return { doc, score: Math.round(score * 10) / 10, matched: [...new Set(matched)], reqIds };
}

export interface ProposeOptions {
  perIndicator?: number; // أقصى عدد للمؤشر الواحد في المدرسة
  existing?: Set<string>; // `${docId}|${nodeId}|${schoolId}`
}

export function schoolsForDoc(doc: PDoc, schools: PSchool[]): { ids: string[]; stage: Stage | null } {
  const stage = detectStage(`${doc.path} ${doc.name}`, doc.text);
  if (stage) {
    const s = schools.find((x) => x.stage === stage);
    if (s) return { ids: [s.id], stage };
  }
  if (doc.rootSchoolId) return { ids: [doc.rootSchoolId], stage: schools.find((x) => x.id === doc.rootSchoolId)?.stage ?? null };
  // مجلد مشترك (الخطط والمبنى): يخص المدرستين
  return { ids: schools.map((s) => s.id), stage: null };
}

export function propose(docs: PDoc[], indicators: PIndicator[], schools: PSchool[], opts: ProposeOptions = {}): Proposal[] {
  const K = opts.perIndicator ?? 5;
  const existing = opts.existing ?? new Set<string>();
  const usable = docs.filter((d) => !d.duplicateOf);
  const placement = new Map(usable.map((d) => [d.id, schoolsForDoc(d, schools)]));
  const courseOf = new Map(usable.map((d) => [d.id, detectCourse(`${d.name} ${d.path} ${d.text.slice(0, 3000)}`)]));
  const teacherUse = new Map<string, number>(); // استخدام المعلمة عبر كل المؤشرات
  const docUse = new Map<string, number>(); // الملف نفسه عبر المؤشرات
  const out: Proposal[] = [];

  const active = indicators.filter((i) => !SKIP_PREFIXES.some((p) => i.code.startsWith(p)));
  // المؤشرات الأقل مرشحين أولا حتى لا تستهلك المؤشرات العامة أفضل الملفات
  const scoredByInd = active.map((ind) => {
    const hints = HINTS[ind.code] ?? [];
    const indTokens = new Set(tokens(`${ind.text} ${ind.requirements.map((r) => r.text).join(" ")}`));
    const scored = usable.map((d) => scoreDoc(d, ind, hints, indTokens)).filter((x): x is Scored => !!x);
    return { ind, scored };
  });
  scoredByInd.sort((a, b) => a.scored.length - b.scored.length);

  for (const { ind, scored } of scoredByInd) {
    for (const school of schools) {
      const cands = scored.filter((s) => placement.get(s.doc.id)!.ids.includes(school.id));
      const chosen: Scored[] = [];
      const tCount = new Map<string, number>();
      const cCount = new Map<string, number>();
      const acts = new Set<string>();
      const pool = [...cands];
      while (chosen.length < K && pool.length) {
        let best = -1;
        let bestVal = 0;
        for (let i = 0; i < pool.length; i++) {
          const s = pool[i];
          const t = teacherOf(s.doc);
          const c = courseOf.get(s.doc.id);
          let v = s.score;
          if (t) v *= Math.pow(0.4, tCount.get(t) ?? 0) * Math.pow(0.93, Math.min(teacherUse.get(t) ?? 0, 8));
          if (c) v *= Math.pow(0.6, cCount.get(c) ?? 0);
          if (acts.has(activityKey(s.doc))) v *= 0.15;
          v *= Math.pow(0.7, docUse.get(s.doc.id) ?? 0);
          if (v > bestVal) {
            bestVal = v;
            best = i;
          }
        }
        if (best < 0 || bestVal < 3) break;
        const s = pool.splice(best, 1)[0];
        chosen.push(s);
        const t = teacherOf(s.doc);
        const c = courseOf.get(s.doc.id);
        if (t) tCount.set(t, (tCount.get(t) ?? 0) + 1);
        if (c) cCount.set(c, (cCount.get(c) ?? 0) + 1);
        acts.add(activityKey(s.doc));
      }
      chosen.forEach((s, rank) => {
        const key = `${s.doc.id}|${ind.id}|${school.id}`;
        const t = teacherOf(s.doc);
        if (t) teacherUse.set(t, (teacherUse.get(t) ?? 0) + 1);
        docUse.set(s.doc.id, (docUse.get(s.doc.id) ?? 0) + 1);
        if (existing.has(key)) return;
        const p = placement.get(s.doc.id)!;
        const c = courseOf.get(s.doc.id) ?? null;
        const parts = [
          `تطابق مع المؤشر: ${s.matched.slice(0, 4).join("، ")}`,
          t ? `المعلمة: ${t}` : null,
          c ? `المقرر: ${c}` : null,
          p.stage ? `المرحلة: ${p.stage === "middle" ? "متوسط" : "ثانوي"}${p.stage && s.doc.rootSchoolId && s.doc.rootSchoolId !== school.id ? " (حُددت من محتوى الملف)" : ""}` : null,
          s.doc.wordCount >= 40 ? "نص قابل للتحقق" : s.doc.mime.startsWith("image/") ? "صورة: يلزم التأكد من محتواها" : null,
          `ترتيبه ${rank + 1} من ${chosen.length} بعد التنويع`,
        ].filter(Boolean);
        out.push({
          documentId: s.doc.id,
          nodeId: ind.id,
          schoolId: school.id,
          score: s.score,
          teacher: t,
          course: c,
          stage: p.stage,
          matched: s.matched,
          requirementIds: s.reqIds,
          why: `اقتراح آلي: ${parts.join(" · ")}`,
          classification: rank === 0 && s.doc.wordCount >= 40 ? "primary_strong" : "supporting",
        });
      });
    }
  }
  return out;
}
