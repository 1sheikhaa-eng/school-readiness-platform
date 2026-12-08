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
    codes: ["1-2-1-4", "1-5-1-1", "1-5-1-2", "1-3-1-2", "3-2-1-2", "3-2-1-7", "2-1-1-8"],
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
    codes: ["4-1-1-1", "4-1-1-2", "4-1-1-3", "4-1-1-4", "4-2-1-1", "4-2-1-2", "4-2-1-3"],
    ownerPattern: /الأمن والسلامة|الشؤون المدرسية/, committees: ["لجنة الأمن والسلامة"],
    keywords: ["الامن", "السلامه", "الاخلاء", "الصيانه", "النظافه", "الطوارئ"],
  },
  {
    key: "activity", name: "النشاط والتطوع والموهوبات", icon: "🌟", color: "emerald",
    codes: ["1-2-1-1", "1-2-1-5", "3-2-1-1", "3-2-1-4", "2-1-1-5"],
    ownerPattern: /رائدة النشاط|التطوع|الموهوب|المسابقات/, committees: ["مجلس الحوار الطلابي"],
    keywords: ["النشاط", "تطوع", "التطوع", "التطوعي", "الموهوبات", "المسابقات"],
  },
  {
    key: "academic", name: "الشؤون التعليمية والمعلمات", icon: "📚", color: "teal",
    codes: ["2-1-1-1", "2-1-1-2", "2-1-1-3", "2-1-1-4", "2-1-1-6", "2-1-1-7", "2-1-1-9", "2-1-1-5", "2-1-1-8", "2-2-1-1", "2-2-1-2", "2-2-1-3", "2-2-1-4", "1-4-1-4", "1-4-1-5", "3-2-1-6", "3-1-1-1", "3-1-1-2", "3-1-1-3", "3-1-1-4", "3-1-1-5", "3-1-1-6"],
    ownerPattern: /الشؤون التعليمية|المعلمات|المعلمة|التطوير المهني|التحصيل|الاختبارات/, committees: ["لجنة التحصيل الدراسي"],
    keywords: ["التحصيل", "الشؤون التعليميه", "خطه علاجيه", "التطوير المهني"],
  },
  {
    key: "leadership", name: "القيادة والإدارة والتخطيط", icon: "🏛️", color: "pink",
    codes: ["1-1-1-1", "1-1-1-2", "1-2-1-2", "1-3-1-1", "1-3-1-3", "1-4-1-1", "1-4-1-2", "1-4-1-3", "1-4-1-6", "1-4-1-7"],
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

export type ItemState = "linked" | "drive" | "missing";
export interface IndicatorReport {
  code: string;
  text: string;
  strength: Strength;
  external: string[];
  items: { item: string; state: ItemState }[];
  practices: string[];
  responsible: string;
}

/** يدمج سجلات المدرسة مع الشواهد المحتملة في دليل الهيئة، بلا تكرار */
export function mergeItems(schoolRecords: string[], official: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of [...schoolRecords, ...official]) {
    const k = keyOf(x);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
}

/** الكلمات العامة لا تكفي لإثبات أن الشاهد موجود */
const ITEM_GENERIC = new Set(
  ["سجل", "عينه", "نماذج", "نموذج", "تقرير", "تقارير", "عن", "ملف", "متابعه", "شواهد", "المدرسه", "مدرسه", "المتعلمين", "المتعلم", "الطلاب", "الطالب", "المنفذه", "فعليا", "الخاصه", "المرتبطه", "بواقع", "حياتهم", "مدير", "مدى", "تقدمها", "اعداد"].map(normalizeText),
);
function itemKeys(item: string) {
  const t = normalizeText(item).split(" ").filter((w) => w.length > 2 && !ITEM_GENERIC.has(w)).map((w) => (w.startsWith("ال") && w.length > 4 ? w.slice(2) : w));
  return [...new Set(t)].sort((a, b) => b.length - a.length).slice(0, 2);
}
const keyOf = (x: string) => itemKeys(x).sort().join(" ") || normalizeText(x);
export function itemFound(item: string, hay: string[]) {
  const k = itemKeys(item);
  return k.length > 0 && hay.some((h) => k.every((x) => h.includes(x)));
}
/** حالة كل شاهد محتمل (من دليل الهيئة) للمؤشر: مربوط، أو في المجلدات بلا ربط، أو غير موجود */
export function itemStates(items: string[], linkedHay: string[], allHay: string[]) {
  return items.map((item) => ({ item, state: (itemFound(item, linkedHay) ? "linked" : itemFound(item, allHay) ? "drive" : "missing") as ItemState }));
}

export interface PartyReport {
  party: Party;
  indicators: IndicatorReport[];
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

/** ما ينقص الجهة نفسها (ما يحتاج رفعا منها)، وليس ما ينتظر ربط الفريق أو اعتماده */
export function missingFor(i: IndicatorReport) {
  if (i.strength === "ok") return [];
  return i.items.filter((x) => x.state === "missing").map((x) => x.item);
}
export function needsFromParty(i: IndicatorReport) {
  return i.strength !== "ok" && (missingFor(i).length > 0 || (!i.items.length && i.strength === "none"));
}

export function gapCount(r: PartyReport) {
  return (
    r.indicators.filter(needsFromParty).length +
    r.records.filter((x) => x.status === "missing" || (x.status !== "present" && !x.hasFiles)).length +
    (r.plan.plan ? 0 : 1) + (r.plan.schedule ? 0 : 1) +
    r.committees.filter((c) => !c.members || !c.meetings).length
  );
}

/** طريقة توثيق كل نوع من الشواهد (توجيه تنظيمي للمدرسة) */
const FORMATS: [RegExp, string, string][] = [
  [/خطة|الخطة/, "الخطة", "الأهداف، البرامج، المسؤولة عن كل برنامج، التوقيت، مؤشر النجاح، واعتماد القائدة"],
  [/اجتماع|محضر|محاضر|لجنة|اللجان|مجالس|مجلس|فريق/, "المحضر", "التاريخ، الحاضرات، البنود، القرارات، المسؤولة والموعد، والتوقيعات"],
  [/برامج|البرامج|أنشطة|الأنشطة|نشاط|فعاليات|الفعاليات|مبادرات|مسابقات|المسابقات|تطوع|مشاركات|حملة|تحدي|سد الفجوة|الموهوب|مشاركة الأسرة|العمل التعاوني|المجتمعات المهنية/, "تقرير البرنامج أو الفعالية", "الاسم، التاريخ، الفئة المستهدفة وعددها، الهدف، صورتان إلى أربع، والنتيجة أو الأثر"],
  [/استبان|رضا|استطلاع/, "الاستبانة", "عدد المستجيبين، النتائج بالنسب، قراءة مختصرة، وإجراء التحسين المترتب عليها"],
  [/حضور|استئذان|حالات|الحالات|مخالفات|المخالفات|غياب|الغياب|انضباط|الانضباط|سلوك|السلوك|حماية|الشكاوى|حصر/, "سجل المتابعة", "مؤرخ بالحالة والإجراء والنتيجة، دون أسماء الطالبات أو بياناتهن"],
  [/عينة|نماذج|أعمال|منتجات|إنجاز|تحضير|مصفوفة|أساليب وأدوات التقويم/, "العينة", "نموذجان إلى ثلاثة من صفوف أو معلمات مختلفة، مؤرخة وواضحة"],
  [/منصة|مدرستي|رقمي|الرقمية|إلكتروني/, "من المنصة", "تقرير مصدَّر أو لقطة شاشة مؤرخة تظهر الاسم والتاريخ"],
  [/شهادة/, "الشهادة", "صورة واضحة سارية الصلاحية"],
  [/تحليل|نتائج|النتائج|تحصيل|التحصيل|الاختبارات/, "التحليل", "النتائج بالأرقام، تصنيف المستويات، أسباب الضعف، والإجراء العلاجي ومتابعته"],
  [/صيانة|الصيانة|نظافة|النظافة|بلاغات|البلاغات|الدعم الموحد|الاحتياجات|العهد|التجهيزات|المعامل/, "الصيانة والمرافق", "البلاغ أو الطلب، تاريخ التنفيذ، صورة قبل وبعد، وتوقيع الاستلام"],
  [/مقصف|الموجه الصحي/, "سجل المتابعة", "مؤرخ بالحالة والإجراء والنتيجة، دون أسماء الطالبات أو بياناتهن"],
  [/زيارات|الزيارات/, "الزيارة الصفية", "نموذج الزيارة المعبأ: التاريخ، المعلمة، الصف، الملاحظات، والتوصية ومتابعتها"],
  [/متابعة|المتابعة|التوجيه|التواصل|بيانات|التكليفات|الوصف الوظيفي|الرخص|الرخصة|النمو المهني|التطوير المهني|التحفيز|التكريم|الشراكة|التبليغات|النشرات|التقارير|التقويم الذاتي|الأمن والسلامة/, "الوثيقة", "نسخة مؤرخة ومعتمدة، مع ما يثبت التنفيذ (كشف، صور، أو تقرير مختصر)"],
];
const formOf = (item: string) => FORMATS.find(([re]) => re.test(item))?.[1];
export function formatsFor(items: string[]) {
  const out = new Map<string, string>();
  for (const it of items) {
    const f = FORMATS.find(([re]) => re.test(it));
    if (f) out.set(f[1], f[2]);
  }
  return [...out.entries()];
}

const short = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);
const ORD = ["أولا", "ثانيا", "ثالثا", "رابعا"];

/** رسالة جاهزة لمسؤولة الجهة: ما المطلوب لكل مؤشر بالضبط، وكيف يوثق، وأين يرفع، ومتى */
export function buildMessage(r: PartyReport, schoolName: string, due: string) {
  const sections: string[][] = [];
  const all: string[] = [];
  const asked = new Set<string>();

  const planNeeds: string[] = [];
  if (!r.plan.plan) planNeeds.push(`خطة ${r.party.name} للعام 1448: الأهداف، البرامج، المسؤولة، التوقيت، مؤشر النجاح، واعتماد القائدة.`);
  if (!r.plan.schedule) planNeeds.push("جدول زمني للبرامج والفعاليات موزع على أسابيع الفصل.");
  if (planNeeds.length) sections.push(["الخطة والجدول", ...planNeeds.map((x) => `- ${x}`)]);

  const ind: string[] = [];
  const teacherBy = new Map((r.teacherMatrix ? teacherNeeds(r.teacherMatrix) : []).map((t) => [t.code, t]));
  let n = 0;
  for (const i of r.indicators) {
    const miss = missingFor(i);
    const t = teacherBy.get(i.code);
    if (!needsFromParty(i) && !t) continue;
    n++;
    ind.push(`${n}) المؤشر ${i.code}: ${short(i.text)}`);
    if (i.responsible) ind.push(`   المسؤول: ${i.responsible}`);
    if (miss.length) {
      ind.push("   المطلوب رفعه:");
      for (const m of miss) { const f = /^سجل/.test(m) ? undefined : formOf(m); ind.push(f ? `   - ${m} (${f})` : `   - ${m}`); asked.add(keyOf(m)); }
      all.push(...miss);
    }
    else if (!i.items.length) ind.push("   - شواهد تثبت تحقق المؤشر في الواقع (وثيقة أو تقرير مع صور)");
    if (i.practices.length && needsFromParty(i)) {
      ind.push("   ويُراعى أن تُظهر الشواهد:");
      ind.push(...i.practices.slice(0, 3).map((p) => `   • ${short(p, 110)}`));
    }
    if (i.external.length) ind.push(`   (يمكن الاستفادة من: ${i.external.join("، ")})`);
    if (t) ind.push(t.general ? "   المطلوب من: أغلب المعلمات" : `   المطلوب من: ${t.lacking.join("، ")}`);
  }
  if (ind.length) sections.push(["شواهد المؤشرات", ...ind]);

  const other: string[] = [];
  for (const c of r.committees) {
    if (!c.members) other.push(`- تشكيل ${c.name} وأسماء العضوات وصفاتهن.`);
    if (!c.meetings) other.push(`- محاضر اجتماعات ${c.name}.`);
  }
  for (const x of r.records.filter((x) => (x.status === "missing" || (x.status !== "present" && !x.hasFiles)) && !asked.has(keyOf(x.title)))) {
    other.push(`- ملف «${x.title}» كما في دليل ملفات المدرسة.`);
    all.push(x.title);
  }
  if (r.committees.some((c) => !c.meetings)) all.push("محاضر");
  if (other.length) sections.push(["السجلات واللجان", ...other]);

  const head = ["السلام عليكم ورحمة الله وبركاته،", `الأستاذة الفاضلة مسؤولة ${r.party.name}،`];
  if (!sections.length) return [...head, `ملف ${r.party.name} في ${schoolName} مكتمل حاليا، شكرا لجهودكن. نأمل الاستمرار في رفع الشواهد أولا بأول.`].join("\n");

  const L = [...head, `ضمن استعداد ${schoolName} للاعتماد المدرسي، نأمل تزويد فريق التقويم بما يلي:`, ""];
  sections.forEach(([title, ...lines], k) => L.push(`${ORD[k]}: ${title}`, ...lines, ""));
  const f = formatsFor(all).filter(([name]) => name !== "الخطة" || all.some((x) => /خطة|الخطة/.test(x)));
  if (f.length) { L.push("طريقة التوثيق:"); for (const [name, how] of f) L.push(`- ${name}: ${how}.`); L.push(""); }
  L.push(
    `مكان الرفع: مجلد ${r.party.name} في Google Drive.`,
    "تسمية الملف: رقم المؤشر - اسم الشاهد - التاريخ (مثال: 3-2-1-3 - حملة التغذية الصحية - 1448-05-10).",
    `الموعد: قبل ${due}.`,
    "",
    "شاكرين تعاونكن.",
  );
  return L.join("\n");
}

export function dueInDays(days: number) {
  return new Date(Date.now() + days * 864e5).toLocaleDateString("ar-SA", { weekday: "long", day: "numeric", month: "long" });
}
