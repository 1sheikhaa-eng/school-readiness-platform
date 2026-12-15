import { normalizeText, tokens } from "../text/normalize";
import type { FormTemplate } from "./forms";

export interface FieldError { field: string; message: string }
export interface CheckResult { ok: boolean; errors: FieldError[] }

/** إجابات فارغة المعنى لا تُقبل مهما كان طولها */
const EMPTY = /^(لا يوجد|لايوجد|ما في|مافي|تم|تم التنفيذ|نعم|لا|جيد|ممتاز|كما في المرفق|انظر المرفق|مرفق|حسب الخطة|حسب خطة الوزارة|كما هو مطلوب|n\/?a|na|none|-+|\.+|_+)$/i;

/** عبارات عامة تتكرر في نماذج الوزارة الجاهزة ولا تدل على تنفيذ في مدرستنا */
const BOILERPLATE = [
  "تعزيز الصحه العامه لدي الطلاب",
  "نشر الوعي الصحي بين الطلاب",
  "تنميه شخصيه الطالب من جميع جوانبها",
  "تحقيق الامن النفسي للطلاب",
  "رفع مستوي التحصيل الدراسي",
  "وفق خطه الوزاره",
  "حسب تعليمات الوزاره",
  "تفعيل دور الاسره",
  "غرس القيم الاسلاميه",
].map(normalizeText);

/** يدل على تفصيل محدد: رقم، أو صف/شعبة، أو اسم شهر أو يوم */
const SPECIFIC = /[0-9٠-٩]|الصف|صف |شعب|فصل|الاول|الثاني|الثالث|متوسط|ثانوي|محرم|صفر|ربيع|جماد|رجب|شعبان|رمضان|شوال|القعده|الحجه|سبتمبر|اكتوبر|نوفمبر|ديسمبر|يناير|فبراير|مارس|ابريل|مايو|يونيو|الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس/;

export function jaccard(a: string, b: string) {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let i = 0;
  for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

/** نص قريب جدا من تلميح النموذج أو من إجابة مرسلة سابقا = منسوخ */
export function looksCopied(value: string, others: string[]) {
  const v = normalizeText(value);
  if (v.split(" ").length < 6) return false;
  return others.some((o) => o && (normalizeText(o) === v || jaccard(o, value) >= 0.8));
}

export interface CheckContext {
  yearStart: string;           // بداية العام الدراسي (ISO)
  today: string;               // ISO
  others: string[];            // نصوص إجابات سابقة في نماذج أخرى (لكشف النسخ)
  usedLinks?: string[];        // روابط شواهد استُخدمت في نماذج أخرى
}

/**
 * فحص صارم لإجابات النموذج قبل قبولها. لا يحكم على الجودة النهائية (تراجعها المسؤولة)،
 * لكنه يمنع الفارغ والعام والمنسوخ والمتناقض من الوصول أصلا.
 */
export function checkSubmission(t: FormTemplate, values: Record<string, string>, ctx: CheckContext): CheckResult {
  const errors: FieldError[] = [];
  const err = (field: string, message: string) => errors.push({ field, message });
  const num = (k: string) => (values[k] === undefined || values[k] === "" ? null : Number(values[k]));

  for (const f of t.fields) {
    if (f.readonlyFromGuidance) continue;
    const raw = (values[f.key] ?? "").trim();
    if (!raw) {
      if (f.required) err(f.key, "هذا الحقل مطلوب");
      continue;
    }
    if (f.type === "number") {
      const n = Number(raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
      if (!Number.isFinite(n) || n < 0) { err(f.key, "اكتبي رقما صحيحا"); continue; }
      if (f.max !== undefined && n > f.max) err(f.key, `الرقم أكبر من المعقول (الحد ${f.max})`);
      if (f.notAbove) {
        const top = num(f.notAbove);
        if (top !== null && Number.isFinite(top) && n > top) {
          const other = t.fields.find((x) => x.key === f.notAbove)?.label ?? f.notAbove;
          err(f.key, `لا يمكن أن يكون أكبر من «${other}» (${top})`);
        }
      }
      continue;
    }
    if (f.type === "date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) { err(f.key, "اختاري تاريخا صحيحا"); continue; }
      if (raw > ctx.today) err(f.key, "التاريخ في المستقبل: وثّقي بعد التنفيذ لا قبله");
      else if (raw < ctx.yearStart) err(f.key, "التاريخ قبل بداية العام الدراسي الحالي، والشاهد القديم لا يُقبل");
      continue;
    }
    if (f.type === "url") {
      if (!/^https:\/\/\S+\.\S+/.test(raw)) err(f.key, "الصقي رابطا كاملا يبدأ بـ https://");
      else if (ctx.usedLinks?.includes(raw)) err(f.key, "هذا الرابط استُخدم شاهدا في نموذج آخر؛ لكل نموذج شاهده الخاص");
      continue;
    }
    if (f.type === "select") {
      if (f.options && !f.options.includes(raw)) err(f.key, "اختاري من القائمة");
      continue;
    }
    // نصوص
    const n = normalizeText(raw);
    if (EMPTY.test(raw) || EMPTY.test(n) || /^(.)\1{3,}$/.test(n.replace(/\s/g, ""))) { err(f.key, "إجابة غير مقبولة: اكتبي ما حدث فعلا"); continue; }
    if (f.minChars && raw.length < f.minChars) { err(f.key, `الإجابة قصيرة جدا (${raw.length} من ${f.minChars} حرفا على الأقل)`); continue; }
    if (f.minWords && n.split(" ").length < f.minWords) { err(f.key, `اكتبي ${f.minWords} كلمات على الأقل`); continue; }
    if (f.specific && !SPECIFIC.test(n) && !SPECIFIC.test(raw)) { err(f.key, "الإجابة عامة: اذكري رقما أو صفا أو شعبة أو تاريخا محددا"); continue; }
    if (f.type === "textarea" && BOILERPLATE.some((b) => n.includes(b)) && !SPECIFIC.test(n)) {
      err(f.key, "هذه صياغة عامة من النماذج الجاهزة؛ اكتبي ما يخص مدرستنا تحديدا");
      continue;
    }
    if (f.type === "textarea" && (looksCopied(raw, [f.hint ?? "", f.label]) || looksCopied(raw, ctx.others))) {
      err(f.key, "الإجابة مطابقة أو شبه مطابقة لنص موجود (منسوخ)؛ اكتبيها بما حدث عندكم");
    }
  }

  // اتساق: نفس النص في حقلين مختلفين
  const long = t.fields.filter((f) => f.type === "textarea" && !f.readonlyFromGuidance).map((f) => [f.key, (values[f.key] ?? "").trim()] as const).filter(([, v]) => v.length >= 30);
  for (let i = 0; i < long.length; i++)
    for (let j = i + 1; j < long.length; j++)
      if (jaccard(long[i][1], long[j][1]) >= 0.8 && !errors.some((e) => e.field === long[j][0])) err(long[j][0], "مكرر من إجابة حقل آخر في النموذج نفسه");

  return { ok: errors.length === 0, errors };
}
