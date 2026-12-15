/**
 * نماذج بسيطة تُسند لمنسوبات المدرسة (مثل Forms): حقول قليلة وواضحة، ولكل حقل قواعد صرامة.
 * الهدف جمع بيانات المدرسة الفعلية لا نسخ نماذج الوزارة.
 */
export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "url";

export interface FormField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  hint?: string;
  options?: string[];
  minChars?: number;       // أقل عدد أحرف مقبول للنصوص
  minWords?: number;       // أقل عدد كلمات
  specific?: boolean;      // يجب أن يحوي تفصيلا محددا: رقما أو صفا أو شعبة أو اسما
  max?: number;            // للأرقام
  notAbove?: string;       // لا يتجاوز قيمة حقل آخر (مثل: الجزء لا يتجاوز الكل)
  readonlyFromGuidance?: boolean;
}

export interface FormTemplate {
  key: string;
  title: string;
  intro: string;
  defaultTitle: string;    // اسم المهمة الافتراضي عند الإسناد
  assigneeHint: string;    // من تُسند له عادة
  fields: FormField[];
}

const SOURCE = ["سجل ورقي في المدرسة", "نظام نور", "فحص أو قياس ميداني", "استبانة", "تقارير سابقة"];

const evidenceLink: FormField = {
  key: "evidence_link", label: "رابط الشاهد (صورة السجل أو الملف في Google Drive)", type: "url", required: true,
  hint: "ارفعي صورة أو ملفا في مجلد المدرسة على الدرايف، ثم انسخي الرابط هنا. لا يُقبل النموذج بلا شاهد.",
};

export const FORM_TEMPLATES: Record<string, FormTemplate> = {
  health_baseline: {
    key: "health_baseline",
    title: "بيانات واقع الصحة المدرسية",
    defaultTitle: "تعبئة بيانات واقع الصحة المدرسية",
    assigneeHint: "الموجهة الصحية",
    intro: "هذه الأرقام تُبنى عليها خطة الصحة المدرسية الخاصة بمدرستنا. اكتبيها من سجلاتك الفعلية، والتقديرات أو الأرقام العامة لا تُقبل.",
    fields: [
      { key: "lead_name", label: "اسم الموجهة الصحية", type: "text", required: true, minWords: 2 },
      { key: "total_students", label: "عدد طالبات المدرسة", type: "number", required: true, max: 5000 },
      { key: "chronic_cases", label: "عدد الطالبات ذوات الأمراض المزمنة", type: "number", required: true, notAbove: "total_students" },
      { key: "chronic_types", label: "أبرز الأمراض المزمنة الموجودة (مثل: سكري، ربو، أنيميا) مع عدد كل منها", type: "textarea", required: true, minChars: 15, specific: true },
      { key: "bmi_screened", label: "عدد من أُجري لهن قياس الطول والوزن هذا العام", type: "number", required: true, notAbove: "total_students" },
      { key: "overweight", label: "عدد حالات زيادة الوزن أو السمنة", type: "number", required: true, notAbove: "bmi_screened" },
      { key: "underweight", label: "عدد حالات نقص الوزن", type: "number", required: true, notAbove: "bmi_screened" },
      { key: "health_absence", label: "عدد أيام الغياب لأسباب صحية في آخر شهر", type: "number", required: true },
      { key: "clinic_visits", label: "عدد مراجعات غرفة الإسعاف أو العيادة في الفصل الحالي", type: "number", required: true },
      { key: "vaccination", label: "التطعيمات المقررة للمرحلة", type: "select", required: true, options: ["مكتملة", "مكتملة جزئيا", "لم تبدأ", "لا تنطبق على المرحلة"] },
      { key: "canteen", label: "مطابقة المقصف لاشتراطات الغذاء الصحي", type: "select", required: true, options: ["مطابق", "مطابق جزئيا", "غير مطابق", "لا يوجد مقصف"] },
      { key: "top_issues", label: "أبرز 3 مشكلات صحية لاحظتِها في مدرستنا تحديدا، مع مثال أو رقم لكل منها", type: "textarea", required: true, minChars: 60, minWords: 12, specific: true },
      { key: "data_source", label: "مصدر هذه البيانات", type: "select", required: true, options: SOURCE },
      evidenceLink,
    ],
  },
  counsel_baseline: {
    key: "counsel_baseline",
    title: "بيانات واقع التوجيه والإرشاد الطلابي",
    defaultTitle: "تعبئة بيانات واقع التوجيه والإرشاد",
    assigneeHint: "الموجهة الطلابية",
    intro: "هذه الأرقام تُبنى عليها خطة التوجيه والإرشاد الخاصة بمدرستنا. خطة الوزارة عامة، وخطتنا يجب أن تبدأ من واقع طالباتنا.",
    fields: [
      { key: "lead_name", label: "اسم الموجهة الطلابية", type: "text", required: true, minWords: 2 },
      { key: "total_students", label: "عدد طالبات المدرسة", type: "number", required: true, max: 5000 },
      { key: "absence_rate", label: "نسبة الغياب في الفصل الحالي (%)", type: "number", required: true, max: 100 },
      { key: "late_rate", label: "نسبة التأخر الصباحي (%)", type: "number", required: true, max: 100 },
      { key: "violations", label: "عدد المخالفات السلوكية المسجلة في الفصل الحالي", type: "number", required: true },
      { key: "top_violations", label: "أكثر المخالفات تكرارا، وفي أي صفوف", type: "textarea", required: true, minChars: 30, specific: true },
      { key: "cases", label: "عدد الحالات الفردية التي تتابعينها", type: "number", required: true, notAbove: "total_students" },
      { key: "bullying", label: "عدد بلاغات التنمر أو الإيذاء هذا العام", type: "number", required: true },
      { key: "underachievers", label: "عدد الطالبات المتعثرات دراسيا", type: "number", required: true, notAbove: "total_students" },
      { key: "gifted", label: "عدد الطالبات الموهوبات المكتشفات", type: "number", required: true, notAbove: "total_students" },
      { key: "parent_meetings", label: "عدد لقاءات أولياء الأمور المنفذة هذا العام", type: "number", required: true },
      { key: "top_needs", label: "أبرز احتياجات طالباتنا الإرشادية (نفسية، سلوكية، دراسية، مهنية) مع ما يدل عليها", type: "textarea", required: true, minChars: 60, minWords: 12, specific: true },
      { key: "data_source", label: "مصدر هذه البيانات", type: "select", required: true, options: SOURCE },
      evidenceLink,
    ],
  },
  practice_report: {
    key: "practice_report",
    title: "توثيق تنفيذ ممارسة أو برنامج",
    defaultTitle: "توثيق تنفيذ",
    assigneeHint: "المسؤولة عن التنفيذ",
    intro: "وثّقي ما نُفذ فعلا. الصياغات العامة أو المنسوخة لا تُقبل: اذكري التاريخ والصف والعدد والنتيجة.",
    fields: [
      { key: "practice", label: "المطلوب", type: "textarea", readonlyFromGuidance: true },
      { key: "program", label: "اسم البرنامج أو الإجراء الذي نفذتِه", type: "text", required: true, minChars: 8 },
      { key: "done_on", label: "تاريخ التنفيذ", type: "date", required: true },
      { key: "target_group", label: "الفئة المستهدفة (الصف والشعبة أو الفئة)", type: "text", required: true, minChars: 5, specific: true },
      { key: "beneficiaries", label: "عدد المستفيدات", type: "number", required: true, max: 5000 },
      { key: "what_done", label: "ماذا نُفذ بالتفصيل؟", type: "textarea", required: true, minChars: 80, minWords: 15, specific: true, hint: "الخطوات الفعلية، والأدوات، ومن شارك." },
      { key: "result", label: "النتيجة أو الأثر بالأرقام (قبل وبعد إن وُجد)", type: "textarea", required: true, minChars: 40, specific: true },
      { key: "executor", label: "اسم المنفذة", type: "text", required: true, minWords: 2 },
      { key: "next_step", label: "ما الخطوة التالية للتحسين؟", type: "textarea", minChars: 20 },
      evidenceLink,
    ],
  },
  evacuation_drill: {
    key: "evacuation_drill",
    title: "توثيق تجربة الإخلاء الوهمي",
    defaultTitle: "تنفيذ تجربة إخلاء وتوثيقها",
    assigneeHint: "منسقة الأمن والسلامة",
    intro: "نفذي تجربة الإخلاء أولا وفق الخطوات المرفقة، ثم عبئي هذا النموذج بنتائجها الفعلية.",
    fields: [
      { key: "done_on", label: "تاريخ التجربة", type: "date", required: true },
      { key: "start_time", label: "وقت إطلاق الإنذار", type: "text", required: true, minChars: 3, specific: true, hint: "مثال: 9:40 صباحا" },
      { key: "participants", label: "عدد المشاركات (طالبات ومنسوبات)", type: "number", required: true, max: 5000 },
      { key: "evac_minutes", label: "زمن الإخلاء الكامل بالدقائق", type: "number", required: true, max: 60 },
      { key: "assembly_point", label: "نقطة التجمع", type: "text", required: true, minChars: 4 },
      { key: "observations", label: "الملاحظات التي رُصدت (ازدحام، باب مغلق، طالبة تأخرت...)", type: "textarea", required: true, minChars: 40, minWords: 8 },
      { key: "corrective", label: "الإجراءات التصحيحية ومن ينفذها ومتى", type: "textarea", required: true, minChars: 30, minWords: 6 },
      { key: "supervisor", label: "اسم المشرفة على التجربة", type: "text", required: true, minWords: 2 },
      evidenceLink,
    ],
  },
};

/** خطوات عملية تظهر للمكلفة قبل النموذج، للممارسات التي تحتاج عملا فعليا */
export const ACTION_STEPS: Record<string, string[]> = {
  evacuation_drill: [
    "نسّقي مع القائدة على يوم ووقت التجربة دون إبلاغ الطالبات مسبقا بالتوقيت.",
    "وزعي الأدوار: مسؤولة كل دور، ومسؤولة نقطة التجمع، ومسؤولة حصر الأعداد، ومسؤولة الطالبات ذوات الإعاقة.",
    "أطلقي الإنذار وسجّلي الوقت، وأوقفي الساعة عند اكتمال الحصر في نقطة التجمع.",
    "صوّري التجربة (دون إظهار وجوه الطالبات) وصوّري ورقة الحصر.",
    "اجتمعي بفريق السلامة بعدها مباشرة وسجّلي الملاحظات والإجراءات التصحيحية.",
  ],
  practice_report: [
    "نفذي الإجراء المطلوب فعليا مع الفئة المستهدفة.",
    "احتفظي بما يثبت التنفيذ: صور، كشف حضور، نماذج أعمال، نتائج قياس.",
    "ارفعي الشاهد في مجلد المدرسة على الدرايف، ثم عبئي النموذج برابطه.",
  ],
  health_baseline: [
    "ارجعي إلى سجل الموجهة الصحية وسجل غرفة الإسعاف وكشوف القياس.",
    "إذا لم يُجرَ قياس الطول والوزن بعد، أجريه لعينة من كل صف قبل التعبئة.",
    "صوّري الصفحة التي أخذتِ منها الأرقام وارفعيها في الدرايف.",
  ],
  counsel_baseline: [
    "استخرجي نسب الغياب والتأخر من نظام نور للفصل الحالي.",
    "ارجعي إلى سجل المخالفات السلوكية وسجل الحالات الفردية.",
    "صوّري ملخص التقرير من نور أو السجل وارفعيه في الدرايف.",
  ],
};
