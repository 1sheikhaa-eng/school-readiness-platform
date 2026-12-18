import type { DocModel } from "./doc-model";
import { renderPlan } from "./plan-doc";

/**
 * مولد الخطط من بيانات المنصة: يبدأ من تشخيص واقع المدرسة (نموذج البيانات المقبول)،
 * ويختار البرامج التي يستدعيها هذا الواقع، ويحسب المستهدفات من خط الأساس،
 * ويوزعها على أشهر العام، ويسند كل برنامج لعضوة فعلية في اللجنة.
 * ما لا يتوفر له مصدر يُترك واضحا «يُستكمل» ولا يُخترع.
 */

export interface PlanMember { full_name: string; title: string | null; member_role: string }
export interface PlanData {
  schoolName: string;
  yearLabel: string;
  yearStart: string;
  yearEnd: string;
  committee: { name: string; members: PlanMember[] } | null;
  baseline: Record<string, string> | null;
  baselineBy: string | null;
  baselineOn: string | null;
  evidence: { code: string; docName: string; verdict: string }[];
  results: { code: string; text: string }[];
  generatedOn: string;
}

type B = Record<string, string>;
const n = (b: B | null, k: string) => (b && b[k] !== undefined && b[k] !== "" ? Number(b[k]) : null);
const pctOf = (part: number | null, whole: number | null) => (part !== null && whole ? Math.round((part / whole) * 1000) / 10 : null);
const fmt = (v: number | null, suffix = "") => (v === null || Number.isNaN(v) ? "يُستكمل" : `${v}${suffix}`);

interface Program {
  name: string;
  codes: string[];
  objective: (b: B | null) => string;
  activities: string[];
  measure: string;
  baseline: (b: B | null) => string;   // قيمة خط الأساس للمؤشر
  source: string;                       // مصدر بيانات المؤشر
  freq: string;                         // دورية القياس
  target: (b: B | null) => string;
  months: [number, number];            // من الشهر رقم .. إلى (0 = أول شهر في العام)
  ownerTitle: RegExp;                   // لاختيار المسؤولة من أعضاء اللجنة
  ownerFallback: string;
  evidence: string;
  include: (b: B | null) => boolean;    // هل يستدعيه واقع المدرسة؟
  why: (b: B | null) => string;
}

/** أشهر العام الدراسي بالهجري والميلادي */
export function yearMonths(start: string, end: string) {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  const hij = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { month: "long", timeZone: "UTC" });
  const gr = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long", timeZone: "UTC" });
  while (d <= e && out.length < 12) {
    const mid = new Date(d.getTime() + 14 * 86400000);
    out.push(`${hij.format(mid)} (${gr.format(d)})`);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

function owner(p: Program, members: PlanMember[]) {
  const m = members.find((x) => p.ownerTitle.test(`${x.title ?? ""} ${x.full_name}`));
  return m ? `${m.full_name}${m.title ? ` (${m.title})` : ""}` : `${p.ownerFallback} (يُحدَّد الاسم)`;
}

// ---------------------------------------------------------------------------
// الصحة المدرسية
// ---------------------------------------------------------------------------
const HEALTH: Program[] = [
  {
    name: "حصر الحالات المرضية والملف الصحي", codes: ["3-2-1-3"],
    objective: (b) => `تحديث الملف الصحي لجميع الطالبات (${fmt(n(b, "total_students"))} طالبة) ومتابعة ${fmt(n(b, "chronic_cases"))} حالة مرض مزمن بخطة فردية`,
    activities: ["تحديث استمارة الحالة الصحية لكل طالبة وإبلاغ المعلمات بالحالات التي تحتاج انتباها", "خطة طوارئ فردية لكل حالة مزمنة (سكري، ربو…) معلقة في غرفة الإسعاف", "تواصل مع أسر الحالات المزمنة مرة كل فصل"],
    baseline: (b) => `${fmt(n(b, "chronic_cases"))} حالة مزمنة؛ نسبة الملفات المحدثة يُستكمل`, source: "كشف الحصر الصحي ونظام نور", freq: "بداية كل فصل",
    measure: "نسبة الطالبات ذوات الملف الصحي المحدث، ونسبة الحالات المزمنة التي لها خطة فردية",
    target: () => "100% من الملفات محدثة، و100% من الحالات المزمنة لها خطة فردية",
    months: [0, 1], ownerTitle: /صح/, ownerFallback: "الموجهة الصحية", evidence: "كشف الحصر، نماذج الخطط الفردية، سجل التواصل مع الأسر",
    include: () => true, why: (b) => `يوجد ${fmt(n(b, "chronic_cases"))} حالة مزمنة: ${b?.chronic_types ?? "يُستكمل"}`,
  },
  {
    name: "برنامج الوزن الصحي والتغذية", codes: ["3-2-1-3"],
    objective: (b) => {
      const ow = pctOf(n(b, "overweight"), n(b, "bmi_screened"));
      return `خفض نسبة زيادة الوزن بين الطالبات المقاسات من ${fmt(ow, "%")} ورفع الوعي بالغذاء الصحي`;
    },
    activities: ["قياس الطول والوزن لكل الصفوف وتصنيف النتائج", "لقاءات توعوية قصيرة في الطابور والإذاعة عن الإفطار الصحي وشرب الماء", "متابعة فردية للطالبات في فئة السمنة ونقص الوزن مع إشعار الأسرة", "مراجعة أصناف المقصف أسبوعيا"],
    baseline: (b) => `${fmt(pctOf(n(b, "overweight"), n(b, "bmi_screened")), "%")} زيادة وزن`, source: "كشوف قياس الطول والوزن", freq: "قياس قبلي وبعدي، والمقصف أسبوعيا",
    measure: "نسبة زيادة الوزن ونقصه بين قياسين (بداية العام ونهايته)، ونسبة مطابقة المقصف",
    target: (b) => {
      const ow = pctOf(n(b, "overweight"), n(b, "bmi_screened"));
      return ow === null ? "يُحسب بعد استكمال القياس" : `أن تنخفض النسبة إلى ${Math.max(0, Math.round((ow * 0.9) * 10) / 10)}% أو أقل في القياس البعدي، ومقصف مطابق 100%`;
    },
    months: [1, 8], ownerTitle: /صح/, ownerFallback: "الموجهة الصحية", evidence: "كشوف القياس القبلي والبعدي، صور الفعاليات، نموذج متابعة المقصف",
    include: (b) => !b || (n(b, "overweight") ?? 0) + (n(b, "underweight") ?? 0) > 0 || (b.canteen ?? "") !== "مطابق",
    why: (b) => `زيادة الوزن ${fmt(n(b, "overweight"))} ونقصه ${fmt(n(b, "underweight"))} من ${fmt(n(b, "bmi_screened"))} طالبة مقاسة، والمقصف: ${b?.canteen ?? "يُستكمل"}`,
  },
  {
    name: "الوقاية من العدوى وتقليل الغياب المرضي", codes: ["3-2-1-3"],
    objective: (b) => `خفض أيام الغياب لأسباب صحية (${fmt(n(b, "health_absence"))} يوما في آخر شهر) عبر عادات النظافة والوقاية`,
    activities: ["حملة غسل اليدين وآداب العطاس مع تطبيق عملي في كل فصل", "متابعة التطعيمات المقررة للمرحلة وحصر غير المكتملات", "إشعار الأسرة عند تكرار الغياب المرضي وتوجيهها"],
    baseline: (b) => `${fmt(n(b, "health_absence"))} يوم غياب مرضي شهريا`, source: "تقرير الغياب الشهري في نور", freq: "شهريا",
    measure: "أيام الغياب لأسباب صحية شهريا، ونسبة اكتمال التطعيمات",
    target: (b) => {
      const a = n(b, "health_absence");
      return a === null ? "يُحسب بعد استكمال البيانات" : `انخفاض الغياب المرضي الشهري إلى ${Math.round(a * 0.8)} يوما أو أقل`;
    },
    months: [2, 6], ownerTitle: /صح/, ownerFallback: "الموجهة الصحية", evidence: "إحصاء الغياب الشهري من نور، كشف التطعيمات، صور التطبيق",
    include: () => true, why: (b) => `الغياب المرضي ${fmt(n(b, "health_absence"))} يوما، والتطعيمات: ${b?.vaccination ?? "يُستكمل"}`,
  },
  {
    name: "الإسعافات الأولية والاستجابة للطوارئ الصحية", codes: ["3-2-1-3", "4-1-1-1"],
    objective: (b) => `رفع جاهزية المنسوبات للتعامل مع الحالات الطارئة (${fmt(n(b, "clinic_visits"))} مراجعة لغرفة الإسعاف هذا الفصل)`,
    activities: ["تدريب عملي للمعلمات والمناوبات على الإسعافات الأولية", "تجهيز حقيبة إسعاف في كل دور ومراجعة صلاحية محتوياتها شهريا", "سجل يومي لمراجعات غرفة الإسعاف وتحليل أسبابها شهريا"],
    baseline: (b) => `${fmt(n(b, "clinic_visits"))} مراجعة للإسعاف هذا الفصل`, source: "سجل غرفة الإسعاف وكشف التدريب", freq: "شهريا",
    measure: "عدد المتدربات، ونسبة اكتمال حقائب الإسعاف، وأكثر أسباب المراجعة",
    target: () => "تدريب جميع المناوبات، واكتمال الحقائب 100% في كل مراجعة شهرية",
    months: [1, 3], ownerTitle: /صح|سلام/, ownerFallback: "الموجهة الصحية مع منسقة الأمن والسلامة", evidence: "كشف حضور التدريب، نموذج فحص الحقائب، تحليل سجل الإسعاف",
    include: () => true, why: (b) => `مراجعات الإسعاف ${fmt(n(b, "clinic_visits"))} هذا الفصل`,
  },
  {
    name: "النشاط البدني والسلوك الصحي", codes: ["3-2-1-3"],
    objective: () => "زيادة ممارسة الطالبات للنشاط البدني والعادات الصحية اليومية",
    activities: ["تمارين صباحية قصيرة مرتين أسبوعيا", "تحدي «خطواتي» أو «ماء يومي» على مستوى الفصول مع لوحة متابعة", "استبانة عادات صحية قبلية وبعدية لعينة من كل صف"],
    baseline: () => "يُقاس بالاستبانة القبلية", source: "استبانة العادات الصحية", freq: "قبلي وبعدي",
    measure: "نتائج استبانة العادات الصحية قبل وبعد، ونسبة المشاركة",
    target: () => "تحسن متوسط الاستبانة البعدية عن القبلية، ومشاركة 70% من الطالبات على الأقل",
    months: [3, 8], ownerTitle: /بدن|نشاط|صح/, ownerFallback: "معلمة التربية البدنية ورائدة النشاط", evidence: "نتائج الاستبانة القبلية والبعدية، لوحة المتابعة، صور",
    include: () => true, why: (b) => b?.top_issues ?? "يُستكمل من نموذج البيانات",
  },
];

// ---------------------------------------------------------------------------
// التوجيه والإرشاد الطلابي
// ---------------------------------------------------------------------------
const COUNSEL: Program[] = [
  {
    name: "المواظبة والحد من الغياب والتأخر", codes: ["1-2-1-3", "1-2-1-4"],
    objective: (b) => `خفض نسبة الغياب من ${fmt(n(b, "absence_rate"), "%")} والتأخر الصباحي من ${fmt(n(b, "late_rate"), "%")}`,
    activities: ["رصد يومي للغياب والتأخر وإشعار الأسرة في اليوم نفسه", "دراسة حالة لكل طالبة تجاوز غيابها 5 أيام مع خطة متابعة", "تكريم شهري للفصول والطالبات الأعلى انضباطا"],
    baseline: (b) => `غياب ${fmt(n(b, "absence_rate"), "%")}، تأخر ${fmt(n(b, "late_rate"), "%")}`, source: "تقارير نور", freq: "أسبوعيا، وتقرير شهري",
    measure: "نسبتا الغياب والتأخر الشهرية من نور",
    target: (b) => {
      const a = n(b, "absence_rate"); const l = n(b, "late_rate");
      return a === null ? "يُحسب بعد استكمال البيانات" : `غياب ${Math.max(0, Math.round(a * 0.8 * 10) / 10)}% أو أقل، وتأخر ${l === null ? "يُستكمل" : `${Math.max(0, Math.round(l * 0.7 * 10) / 10)}% أو أقل`} بنهاية العام`;
    },
    months: [0, 9], ownerTitle: /طلاب|موجه|مرشد/, ownerFallback: "الموجهة الطلابية مع وكيلة شؤون الطالبات", evidence: "تقارير نور الشهرية، دراسات الحالة، سجل التواصل مع الأسر",
    include: () => true, why: (b) => `الغياب ${fmt(n(b, "absence_rate"), "%")} والتأخر ${fmt(n(b, "late_rate"), "%")}`,
  },
  {
    name: "تعزيز السلوك الإيجابي ومعالجة المخالفات", codes: ["1-2-1-4", "1-2-1-3"],
    objective: (b) => `خفض المخالفات السلوكية (${fmt(n(b, "violations"))} مخالفة هذا الفصل) وتعزيز البدائل الإيجابية`,
    activities: ["تحليل المخالفات المسجلة حسب النوع والصف والوقت", "برنامج وقائي موجه للصفوف الأعلى مخالفات", "اتفاق صفي للسلوك يوقعه كل فصل", "لوحة تعزيز ومكافآت للسلوك الإيجابي"],
    baseline: (b) => `${fmt(n(b, "violations"))} مخالفة في الفصل`, source: "سجل المخالفات في نور", freq: "شهريا",
    measure: "عدد المخالفات شهريا حسب النوع والصف",
    target: (b) => { const v = n(b, "violations"); return v === null ? "يُحسب بعد استكمال البيانات" : `${Math.round(v * 0.75)} مخالفة أو أقل في الفصل التالي`; },
    months: [1, 8], ownerTitle: /طلاب|موجه|مرشد/, ownerFallback: "الموجهة الطلابية", evidence: "تحليل سجل المخالفات، الاتفاقات الصفية، صور لوحة التعزيز",
    include: (b) => !b || (n(b, "violations") ?? 1) > 0, why: (b) => `أكثر المخالفات: ${b?.top_violations ?? "يُستكمل"}`,
  },
  {
    name: "الحماية من التنمر والإيذاء", codes: ["1-5-1-1", "1-5-1-2"],
    objective: (b) => `بيئة آمنة لكل طالبة، ومعالجة بلاغات التنمر (${fmt(n(b, "bullying"))} بلاغا هذا العام) خلال 48 ساعة`,
    activities: ["تعريف الطالبات بقناة إبلاغ سرية ومعلنة", "حصص توعوية عن التنمر والسلامة الرقمية لكل الصفوف", "إشراف فعّال في الفسح والممرات بجدول معلن", "توثيق كل بلاغ وإجراءاته ونتيجته"],
    baseline: (b) => `${fmt(n(b, "bullying"))} بلاغ`, source: "سجل البلاغات واستبانة الأمان", freq: "كل بلاغ فورا، والاستبانة مرتين",
    measure: "عدد البلاغات وزمن معالجتها، ونتيجة استبانة الشعور بالأمان",
    target: () => "معالجة 100% من البلاغات خلال 48 ساعة، و90% من الطالبات يشعرن بالأمان في الاستبانة",
    months: [1, 9], ownerTitle: /طلاب|موجه|مرشد|حماي/, ownerFallback: "الموجهة الطلابية (مسؤولة الحماية)", evidence: "سجل البلاغات، كشف التوعية، نتائج الاستبانة",
    include: () => true, why: (b) => `بلاغات التنمر ${fmt(n(b, "bullying"))}`,
  },
  {
    name: "دعم المتعثرات دراسيا", codes: ["1-2-1-4", "2-1-1-8"],
    objective: (b) => `تحسين نتائج ${fmt(n(b, "underachievers"))} طالبة متعثرة بخطط علاجية مع معلمات المواد`,
    activities: ["حصر المتعثرات من نتائج الاختبارات الفترية", "دراسة أسباب التعثر لكل طالبة (دراسي، أسري، صحي)", "خطة علاجية مشتركة مع معلمة المادة والأسرة ومتابعة كل أسبوعين"],
    baseline: (b) => `${fmt(n(b, "underachievers"))} طالبة متعثرة`, source: "نتائج الاختبارات الفترية والخطط العلاجية", freq: "كل اختبار فتري",
    measure: "نسبة المتعثرات اللاتي تحسنت درجاتهن في الاختبار التالي",
    target: (b) => { const u = n(b, "underachievers"); return u === null ? "يُحسب بعد استكمال البيانات" : `تحسن ${Math.ceil(u * 0.7)} طالبة على الأقل من ${u}`; },
    months: [2, 8], ownerTitle: /طلاب|موجه|مرشد/, ownerFallback: "الموجهة الطلابية مع وكيلة الشؤون التعليمية", evidence: "كشف الحصر، الخطط العلاجية، مقارنة الدرجات",
    include: (b) => !b || (n(b, "underachievers") ?? 1) > 0, why: (b) => `المتعثرات ${fmt(n(b, "underachievers"))}`,
  },
  {
    name: "رعاية الموهوبات والتوجيه المهني", codes: ["1-2-1-5"],
    objective: (b) => `رعاية ${fmt(n(b, "gifted"))} طالبة موهوبة وتعريف الطالبات بالمسارات والتخصصات`,
    activities: ["ترشيح الموهوبات وتسجيلهن في البرامج الإثرائية والمسابقات", "لقاء توجيه مهني لكل صف عن المسارات والتخصصات وسوق العمل", "مقياس ميول مهنية للصف الثالث المتوسط والثانوي"],
    baseline: (b) => `${fmt(n(b, "gifted"))} موهوبة`, source: "كشوف الترشيح والمشاركة", freq: "فصليا",
    measure: "عدد المشاركات في البرامج والمسابقات، ونسبة من طبقن مقياس الميول",
    target: () => "مشاركة كل موهوبة في برنامج إثرائي واحد على الأقل، وتطبيق المقياس على 100% من الصفوف المستهدفة",
    months: [2, 7], ownerTitle: /موهوب|طلاب|موجه|مرشد/, ownerFallback: "الموجهة الطلابية ومنسقة الموهوبات", evidence: "كشوف الترشيح، شهادات المشاركة، نتائج المقياس",
    include: () => true, why: (b) => `الموهوبات المكتشفات ${fmt(n(b, "gifted"))}`,
  },
  {
    name: "الشراكة مع الأسرة", codes: ["1-3-1-2"],
    objective: (b) => `زيادة مشاركة الأسر في متابعة بناتهن (${fmt(n(b, "parent_meetings"))} لقاء منفذ حتى الآن)`,
    activities: ["لقاء أولياء أمور مطلع كل فصل", "رسائل دورية للأسر عن التقدم والسلوك", "استطلاع رأي الأسر واستخدام نتائجه في التحسين"],
    baseline: (b) => `${fmt(n(b, "parent_meetings"))} لقاء منفذ`, source: "محاضر اللقاءات وكشوف الحضور", freq: "بعد كل لقاء",
    measure: "عدد اللقاءات ونسبة حضور الأسر، ونتيجة استطلاع الرضا",
    target: () => "لقاء كل فصل على الأقل، وحضور 50% من الأسر أو أكثر",
    months: [0, 9], ownerTitle: /طلاب|موجه|مرشد/, ownerFallback: "الموجهة الطلابية", evidence: "محاضر اللقاءات وكشوف الحضور، نتائج الاستطلاع",
    include: () => true, why: (b) => `لقاءات الأسر المنفذة ${fmt(n(b, "parent_meetings"))}`,
  },
];

export interface PlanSpec {
  key: string;
  title: string;
  party: string;
  codes: string[];
  baselineForm: string;
  committee: RegExp;
  programs: Program[];
  diagnosis: (b: B | null) => string[][];
}

export const PLAN_SPECS: Record<string, PlanSpec> = {
  health_plan: {
    key: "health_plan", title: "خطة الصحة المدرسية", party: "health", codes: ["3-2-1-3"], baselineForm: "health_baseline",
    committee: /صح/, programs: HEALTH,
    diagnosis: (b) => [
      ["عدد الطالبات", fmt(n(b, "total_students"))],
      ["ذوات الأمراض المزمنة", `${fmt(n(b, "chronic_cases"))} (${fmt(pctOf(n(b, "chronic_cases"), n(b, "total_students")), "%")})`],
      ["أبرز الأمراض المزمنة", b?.chronic_types ?? "يُستكمل"],
      ["زيادة الوزن أو السمنة", `${fmt(n(b, "overweight"))} من ${fmt(n(b, "bmi_screened"))} مقاسة (${fmt(pctOf(n(b, "overweight"), n(b, "bmi_screened")), "%")})`],
      ["نقص الوزن", `${fmt(n(b, "underweight"))} (${fmt(pctOf(n(b, "underweight"), n(b, "bmi_screened")), "%")})`],
      ["الغياب لأسباب صحية (آخر شهر)", `${fmt(n(b, "health_absence"))} يوما`],
      ["مراجعات غرفة الإسعاف (الفصل الحالي)", fmt(n(b, "clinic_visits"))],
      ["التطعيمات المقررة", b?.vaccination ?? "يُستكمل"],
      ["المقصف", b?.canteen ?? "يُستكمل"],
      ["أبرز المشكلات الصحية الملاحظة", b?.top_issues ?? "يُستكمل"],
      ["مصدر البيانات", b?.data_source ?? "يُستكمل"],
    ],
  },
  counsel_plan: {
    key: "counsel_plan", title: "خطة التوجيه والإرشاد الطلابي", party: "counsel", codes: ["1-2-1-4", "1-2-1-3", "1-5-1-1", "1-5-1-2", "1-3-1-2", "1-2-1-5"], baselineForm: "counsel_baseline",
    committee: /توجيه|ارشاد|إرشاد/, programs: COUNSEL,
    diagnosis: (b) => [
      ["عدد الطالبات", fmt(n(b, "total_students"))],
      ["نسبة الغياب", fmt(n(b, "absence_rate"), "%")],
      ["نسبة التأخر الصباحي", fmt(n(b, "late_rate"), "%")],
      ["المخالفات السلوكية (الفصل الحالي)", fmt(n(b, "violations"))],
      ["أكثر المخالفات تكرارا", b?.top_violations ?? "يُستكمل"],
      ["الحالات الفردية المتابعة", fmt(n(b, "cases"))],
      ["بلاغات التنمر أو الإيذاء", fmt(n(b, "bullying"))],
      ["المتعثرات دراسيا", `${fmt(n(b, "underachievers"))} (${fmt(pctOf(n(b, "underachievers"), n(b, "total_students")), "%")})`],
      ["الموهوبات المكتشفات", fmt(n(b, "gifted"))],
      ["لقاءات أولياء الأمور المنفذة", fmt(n(b, "parent_meetings"))],
      ["أبرز الاحتياجات الإرشادية", b?.top_needs ?? "يُستكمل"],
      ["مصدر البيانات", b?.data_source ?? "يُستكمل"],
    ],
  },
};

const RISKS: Record<string, string[][]> = {
  health: [
    ["تأخر الأسر في تحديث البيانات الصحية", "ملف صحي ناقص وحالات غير معروفة", "رسالة نصية مع موعد نهائي ومتابعة هاتفية للمتأخرات", "اعتماد بيانات نور وكشف الحصر السابق مؤقتا"],
    ["انشغال المعلمات وقت التدريب", "ضعف جاهزية الاستجابة للطوارئ", "تدريب قصير 30 دقيقة ضمن اجتماع المعلمات", "تدريب المناوبات أولا ثم البقية"],
    ["ضعف التزام المقصف بالاشتراطات", "بقاء العادات الغذائية غير الصحية", "مراجعة أسبوعية موثقة وإشعار المتعهد كتابيا", "رفع الملاحظة لمكتب التعليم"],
  ],
  counsel: [
    ["ضعف تجاوب بعض الأسر", "تكرار الغياب والتعثر", "التواصل بأكثر من قناة (اتصال، رسالة، زيارة) وتوثيق كل محاولة", "دراسة حالة وإحالة للجنة التوجيه"],
    ["كثرة الحالات على الموجهة الطلابية", "تأخر المتابعة الفردية", "توزيع المتابعة على رائدات الفصول بنموذج موحد", "ترتيب الحالات حسب الأولوية أسبوعيا"],
    ["عدم انتظام بيانات الحضور في نور", "قراءة مؤشر غير دقيقة", "مطابقة أسبوعية بين كشف الفصل ونور", "اعتماد كشوف الحضور الورقية للفترة"],
  ],
};

export function buildPlan(spec: PlanSpec, d: PlanData): DocModel {
  const b = d.baseline;
  const members = d.committee?.members ?? [];
  const months = yearMonths(d.yearStart, d.yearEnd);
  const end = months[months.length - 1] ?? "نهاية العام";
  const chosen = spec.programs.filter((p) => p.include(b));
  const chair = members.find((m) => m.member_role === "chair");
  const goals = chosen.map((p, i) => ({
    code: String(i + 1),
    text: `${p.objective(b)}، بحيث يتحقق: ${p.target(b)}، بنهاية ${end}.`,
    why: p.why(b),
    kpis: [{ name: p.measure, baseline: p.baseline(b), target: p.target(b), source: p.source, freq: p.freq, owner: owner(p, members) }],
  }));
  const actions = chosen.flatMap((p, i) => p.activities.map((a) => ({
    goal: String(i + 1), action: a, owner: owner(p, members), support: "أعضاء اللجنة ورائدات الفصول",
    from: Math.min(p.months[0], months.length - 1), to: Math.min(p.months[1], months.length - 1), output: p.evidence,
  })));
  const missing = spec.diagnosis(b).filter(([, v]) => v.includes("يُستكمل")).length;
  const src = b ? `نموذج البيانات (${d.baselineBy ?? ""} ${d.baselineOn ?? ""})` : "يُستكمل من نموذج البيانات";
  const known = d.evidence.filter((e) => spec.codes.includes(e.code));

  return renderPlan({
    fileName: `${spec.title} ${d.yearLabel}`,
    title: spec.title, schoolName: d.schoolName, yearLabel: d.yearLabel,
    banner: !b ? "مسودة: بيانات تشخيص المدرسة لم تُستكمل، فلا تُعتمد الخطة قبل تعبئة نموذج البيانات." : missing ? `مسودة للاعتماد: ${missing} بند في التحليل يحتاج استكمالا.` : "مسودة للاعتماد: راجعيها ووقّعيها ثم ارفعيها في مجلد الشواهد.",
    glance: [
      ["المؤشرات المرتبطة", spec.codes.join("، ")],
      ["الجهة المسؤولة", d.committee ? `${d.committee.name}${chair ? `، برئاسة ${chair.full_name}` : ""}` : "يُستكمل"],
      ["فترة التنفيذ", `${months[0] ?? ""} إلى ${end}`],
      ["عدد الأهداف والإجراءات", `${goals.length} أهداف، ${actions.length} إجراء`],
      ["دورة المراجعة", "متابعة أسبوعية للمنفذات، مراجعة شهرية في اجتماع اللجنة، مراجعة فصلية مع قائدة المدرسة"],
    ],
    situation: [...spec.diagnosis(b).map(([k, v]) => [k, v, k === "مصدر البيانات" ? "" : src]), ...d.results.map((r) => [`نتيجة التقويم ${r.code}`, r.text, "نتائج التقويم الرسمية"])],
    findings: chosen.map((p) => `${p.name}: ${p.why(b)}`),
    goals, actions, months,
    raci: {
      roles: ["قائدة المدرسة", "رئيسة اللجنة", "المسؤولة عن البرنامج", "المعلمات", "الأسرة"],
      rows: chosen.map((p) => ({ task: p.name, cells: ["ع", "س", "م", "س", "ط"] })),
    },
    review: [
      ["تنفيذ", "أسبوعيا", "المسؤولة عن البرنامج", "هل نُفذت إجراءات الأسبوع؟ وحُفظ شاهدها؟", "تحديث عمود الحالة"],
      ["تحقق", "شهريا", d.committee?.name ?? "اللجنة", "قراءة كل مؤشر ومقارنتها بالمستهدف", "سجل المتابعة الشهري ومحضر الاجتماع"],
      ["تحسين", "عند انحراف المؤشر", "رئيسة اللجنة", "سبب الانحراف والإجراء التصحيحي", "تعديل موثق في خطة العمل"],
      ["تقويم", "نهاية كل فصل", "قائدة المدرسة", "تحقق الأهداف وأثرها على الطالبات", "تقرير فصلي يرفع لملف الشواهد"],
    ],
    risks: RISKS[spec.party] ?? [],
    team: members.map((m) => [m.full_name, m.title ?? "", m.member_role === "chair" ? "رئيسة" : m.member_role === "secretary" ? "مقررة" : "عضوة"]),
    annexes: known.length ? [{ title: "ملحق: الشواهد القائمة في المنصة", head: ["المؤشر", "الملف", "حالته في التحليل"], rows: known.map((e) => [e.code, e.docName, e.verdict]), widths: [15, 60, 25] }] : [],
    signatures: [d.committee ? `رئيسة ${d.committee.name}` : "المسؤولة", "قائدة المدرسة"],
    sources: [
      b ? `بيانات التحليل: نموذج «${spec.baselineForm === "health_baseline" ? "بيانات واقع الصحة المدرسية" : "بيانات واقع التوجيه والإرشاد"}» المقبول في المنصة` : "بيانات التحليل: لم تُستكمل",
      d.committee ? `أعضاء الفريق: ${d.committee.name} في الملف الإداري بالمنصة` : "أعضاء الفريق: لا توجد لجنة مطابقة في الملف الإداري",
      "الممارسات المطلوبة: سجل التقويم المدرسي (الدليل الإجرائي، الإصدار الثالث 1447هـ)",
      `أُنشئت تلقائيا من منصة الجاهزية بتاريخ ${d.generatedOn}`,
    ],
  });
}
