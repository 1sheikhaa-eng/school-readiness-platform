import { normalizeText } from "../text/normalize";

/** الجهات التي تتابعها لجنة التميز، وما يخص كل جهة من مؤشرات وسجلات ولجان (تقسيم إجرائي داخلي) */
export interface Party {
  key: string;
  name: string;
  icon: string;
  color: string; // اسم لون Tailwind
  codes: string[];
  ownerPattern: RegExp; // يطابق «المالكة المقترحة» في سجلات المدرسة
  committees: string[];
  keywords: string[]; // للبحث عن خطة الجهة وجدولها في المجلدات
}

export const PARTIES: Party[] = [
  {
    key: "health", name: "الصحة المدرسية", icon: "🩺", color: "rose",
    codes: ["3-2-1-3"], ownerPattern: /صح/, committees: [],
    keywords: ["الصحه", "صحي", "صحيه", "الموجه الصحي", "التغذيه"],
  },
  {
    key: "counsel", name: "التوجيه والإرشاد", icon: "🤝", color: "violet",
    codes: ["1-2-1-4", "1-5-1-1", "1-5-1-2", "2-1-1-8", "1-3-1-2", "3-2-1-2"],
    ownerPattern: /المرشدة/, committees: ["لجنة التوجيه والإرشاد", "مجلس أولياء الأمور"],
    keywords: ["ارشاد", "الارشاد", "التوجيه", "مرشده", "الموجهه الطلابيه", "السلوك الايجابي"],
  },
  {
    key: "students", name: "الشؤون الطلابية والانضباط", icon: "🧭", color: "sky",
    codes: ["1-2-1-3", "3-2-1-5"], ownerPattern: /الشؤون الطلابية/, committees: [],
    keywords: ["الانضباط", "الغياب", "المخالفات", "المناوبه", "الاشراف اليومي"],
  },
  {
    key: "safety", name: "الأمن والسلامة والمبنى", icon: "🛡️", color: "amber",
    codes: ["4-2-1-1", "4-2-1-2", "4-2-1-3", "4-1-1-3", "4-1-1-4"],
    ownerPattern: /الأمن والسلامة|الشؤون المدرسية/, committees: ["لجنة الأمن والسلامة"],
    keywords: ["الامن", "السلامه", "الاخلاء", "الصيانه", "النظافه", "الطوارئ"],
  },
  {
    key: "activity", name: "النشاط والتطوع والموهوبات", icon: "🌟", color: "emerald",
    codes: ["1-2-1-1", "1-2-1-5", "2-1-1-5", "3-2-1-1", "3-2-1-4", "3-2-1-7"],
    ownerPattern: /رائدة النشاط|التطوع|الموهوب|المسابقات/, committees: ["مجلس الحوار الطلابي"],
    keywords: ["النشاط", "تطوع", "التطوع", "التطوعي", "الموهوبات", "المسابقات"],
  },
  {
    key: "academic", name: "الشؤون التعليمية والمعلمات", icon: "📚", color: "teal",
    codes: ["2-1-1-1", "2-1-1-2", "2-1-1-3", "2-1-1-4", "2-1-1-6", "2-1-1-7", "2-1-1-9", "2-2-1-1", "2-2-1-2", "2-2-1-3", "2-2-1-4", "1-4-1-4", "1-4-1-5", "3-2-1-6"],
    ownerPattern: /الشؤون التعليمية|المعلمات|المعلمة|التطوير المهني|التحصيل|الاختبارات/, committees: ["لجنة التحصيل الدراسي"],
    keywords: ["التحصيل", "الشؤون التعليميه", "خطه علاجيه", "التطوير المهني"],
  },
  {
    key: "leadership", name: "القيادة والتخطيط", icon: "🏛️", color: "pink",
    codes: ["1-1-1-1", "1-1-1-2", "1-2-1-2", "1-3-1-1", "1-3-1-3", "1-4-1-6", "1-4-1-7"],
    ownerPattern: /قائدة المدرسة|المساعدة الإدارية/, committees: ["اللجنة الإدارية", "لجنة التميز المدرسي"],
    keywords: ["الخطه التشغيليه", "التشغيليه", "التقويم الذاتي", "خطه التحسين", "الشراكه"],
  },
];

export type Strength = "none" | "pending" | "weak" | "ok";
export const STRENGTH: Record<Strength, { label: string; tone: "bad" | "warn" | "info" | "good" }> = {
  none: { label: "لا يوجد شاهد", tone: "bad" },
  pending: { label: "شواهد بانتظار الاعتماد", tone: "warn" },
  weak: { label: "شاهد واحد معتمد", tone: "info" },
  ok: { label: "مكتمل", tone: "good" },
};

export function strengthOf(approved: number, pending: number): Strength {
  if (approved >= 2) return "ok";
  if (approved === 1) return "weak";
  return pending > 0 ? "pending" : "none";
}

/** هل في المجلدات ملف يبدو خطة أو جدولا لهذه الجهة؟ */
const PLAN = ["خطه", "الخطه", "برنامج", "البرامج"].map(normalizeText);
const SCHED = ["جدول", "الجدول", "جدوله", "زمني", "الزمنيه", "تقويم زمني"].map(normalizeText);
export function planAndSchedule(party: Party, hay: string[]) {
  const kws = party.keywords.map(normalizeText);
  const mine = hay.filter((h) => kws.some((k) => h.includes(k)));
  return {
    files: mine.length,
    plan: mine.some((h) => PLAN.some((p) => h.includes(p))),
    schedule: mine.some((h) => SCHED.some((p) => h.includes(p))),
  };
}

export interface PartyReport {
  party: Party;
  indicators: { code: string; text: string; strength: Strength; external: string[] }[];
  records: { title: string; status: string; hasFiles: boolean }[];
  plan: { files: number; plan: boolean; schedule: boolean };
  committees: { name: string; members: number; meetings: number }[];
  teacherMatrix?: TeacherMatrix;
}

/** مؤشرات تظهر في عمل كل معلمة (اختصار للعرض، والنص الرسمي في بطاقة المؤشر) */
export const TEACHER_CODES: Record<string, string> = {
  "2-1-1-1": "الفروق الفردية وتكافؤ الفرص",
  "2-1-1-2": "تنفيذ المناهج",
  "2-1-1-3": "تنويع الإستراتيجيات",
  "2-1-1-4": "التقنية الرقمية",
  "2-1-1-5": "أنشطة تطبيقية مرتبطة بالحياة",
  "2-1-1-6": "المهارات القرائية والعددية",
  "2-1-1-7": "التفكير والبحث والابتكار",
  "2-1-1-8": "المهارات العاطفية والاجتماعية",
  "2-1-1-9": "الدافعية والاستمتاع بالتعلم",
  "2-2-1-1": "أساليب تقويم متنوعة",
  "2-2-1-2": "تقويم نواتج التعلم",
  "2-2-1-3": "تحليل النتائج وتوظيفها",
  "2-2-1-4": "التغذية الراجعة",
};

export interface TeacherMatrix {
  codes: string[];
  rows: { teacher: string; has: boolean[] }[];
}

/** لكل مؤشر: من تنقصها شواهده؛ وإن نقص عند أغلب المعلمات يُذكر كنقص عام */
export function teacherNeeds(m: TeacherMatrix) {
  return m.codes
    .map((code, j) => {
      const lacking = m.rows.filter((r) => !r.has[j]).map((r) => r.teacher);
      return { code, label: TEACHER_CODES[code] ?? code, lacking, general: m.rows.length > 0 && lacking.length / m.rows.length > 0.6 };
    })
    .filter((x) => x.lacking.length);
}

export function gapCount(r: PartyReport) {
  return (
    r.indicators.filter((i) => i.strength === "none" || i.strength === "pending").length +
    r.records.filter((x) => x.status === "missing" || (x.status !== "present" && !x.hasFiles)).length +
    (r.plan.plan ? 0 : 1) + (r.plan.schedule ? 0 : 1) +
    r.committees.filter((c) => !c.members || !c.meetings).length
  );
}

const short = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);

/** رسالة جاهزة للوكيلة أو المسؤولة */
export function buildMessage(r: PartyReport, schoolName: string, due: string) {
  const L: string[] = [`السلام عليكم ورحمة الله،`, `متابعة الاستعداد للاعتماد المدرسي (${r.party.name}) في ${schoolName}:`, ""];
  const needs: string[] = [];
  if (!r.plan.plan) needs.push("رفع خطة الجهة للفصل الدراسي");
  if (!r.plan.schedule) needs.push("رفع الجدول الزمني للبرامج والفعاليات");
  for (const c of r.committees) {
    if (!c.members) needs.push(`تحديث أعضاء ${c.name}`);
    if (!c.meetings) needs.push(`رفع محاضر اجتماعات ${c.name}`);
  }
  for (const x of r.records.filter((x) => x.status === "missing" || (x.status !== "present" && !x.hasFiles))) needs.push(`سجل «${x.title}»`);
  const perTeacher = new Set(r.teacherMatrix?.codes ?? []);
  const noEv = r.indicators.filter((i) => i.strength === "none" && !perTeacher.has(i.code));
  for (const i of noEv) needs.push(`شواهد للمؤشر ${i.code}: ${short(i.text)}`);
  const weak = r.indicators.filter((i) => i.strength === "weak" && !perTeacher.has(i.code));
  for (const i of weak) needs.push(`شاهد إضافي متنوع للمؤشر ${i.code}`);
  if (r.teacherMatrix) {
    for (const t of teacherNeeds(r.teacherMatrix)) {
      needs.push(t.general ? `شواهد «${t.label}» (${t.code}) لدى أغلب المعلمات` : `شواهد «${t.label}» (${t.code}) لدى: ${t.lacking.join("، ")}`);
    }
  }
  if (!needs.length) return `${L.join("\n")}شكرا لكم، ملف الجهة مكتمل حاليا. نأمل الاستمرار في رفع الشواهد أولا بأول.`;
  L.push("المطلوب:");
  needs.forEach((n, i) => L.push(`${i + 1}. ${n}`));
  L.push("", `نأمل رفعها في المجلد المخصص قبل ${due}، مع كتابة التاريخ واسم الفعالية في اسم الملف.`, "شاكرين تعاونكم.");
  return L.join("\n");
}

export function dueInDays(days: number) {
  return new Date(Date.now() + days * 864e5).toLocaleDateString("ar-SA", { weekday: "long", day: "numeric", month: "long" });
}
