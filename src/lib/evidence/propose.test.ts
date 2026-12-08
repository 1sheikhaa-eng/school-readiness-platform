import { describe, expect, it } from "vitest";
import { activityKey, detectCourse, detectStage, propose, teacherOf, type PDoc, type PIndicator, type PSchool } from "./propose";

const MID = "mid-school";
const SEC = "sec-school";
const schools: PSchool[] = [
  { id: MID, stage: "middle" },
  { id: SEC, stage: "secondary" },
];

let n = 0;
const doc = (p: Partial<PDoc> & { path: string; name: string }): PDoc => ({
  id: `d${++n}`,
  versionId: `v${n}`,
  rootSchoolId: SEC,
  mime: "image/jpeg",
  text: "",
  wordCount: 0,
  modifiedAt: "2026-10-01T00:00:00Z",
  duplicateOf: null,
  teacherFromRoot: true,
  ...p,
});

const ind = (code: string, text: string): PIndicator => ({ id: `n${code}`, code, text, requirements: [] });

describe("detectStage", () => {
  it("يقرأ المرحلة من المسار والاسم", () => {
    expect(detectStage("أ.شيخة الحسين/الأنشطة نشاط الصف الثالث متوسط.jpg")).toBe("middle");
    expect(detectStage("هيفاء الفواز/إنجازات طالبات ٣م في مادة المهارات الحياتية")).toBe("middle");
    expect(detectStage("أ.هند/التحصيل تحليل نتائج 2ث رياضيات.pdf")).toBe("secondary");
    expect(detectStage("أ.هند/المبادرات مبادرة مسارات.pdf")).toBe("secondary");
  });
  it("لا يخلط المتوسط الحسابي بالمرحلة", () => {
    expect(detectStage("أ.هند/التحصيل الدراسي تحليل.pdf", "بلغ المتوسط الحسابي لدرجات الطالبات 78")).toBeNull();
    expect(detectStage("x y", "طالبات الصف الأول المتوسط في الاختبار")).toBe("middle");
  });
});

describe("teacher/course/activity", () => {
  it("يستخرج اسم المعلمة من أول المسار", () => {
    expect(teacherOf({ path: "أ.شيخة الحسين/الأنشطة", teacherFromRoot: true })).toBe("شيخة الحسين");
    expect(teacherOf({ path: "بدرية العمري✨/النمو المهني", teacherFromRoot: true })).toBe("بدرية العمري");
    expect(teacherOf({ path: "الخطط", teacherFromRoot: false })).toBeNull();
  });
  it("يتعرف على المقرر", () => {
    expect(detectCourse("خطة علاجية رياضيات ثالث متوسط")).toBe("الرياضيات");
    expect(detectCourse("لغتي الجميلة")).toBe("اللغة العربية");
  });
  it("صور الفعالية نفسها لها مفتاح واحد", () => {
    expect(activityKey({ name: "IMG_2041.jpg", path: "أ.هند/الأنشطة/اليوم الوطني" })).toBe(activityKey({ name: "IMG_2077.jpg", path: "أ.هند/الأنشطة/اليوم الوطني" }));
  });
});

describe("propose", () => {
  const indicators = [ind("2-1-1-1", "توفر المدرسة فرصا متكافئة للتعلم"), ind("1-4-1-5", "تدعم المدرسة التطوير المهني")];

  it("ينوع المعلمات ولا يكرر الفعالية نفسها، ويضع الملف في مرحلته الصحيحة", () => {
    const docs = [
      // معلمة واحدة لديها ملفات كثيرة قوية
      ...[1, 2, 3, 4].map((i) => doc({ path: "أ.هند التويمان/حصر الضعف و الخطط العلاجية", name: `خطة علاجية ${i} رياضيات 2ث.pdf`, mime: "application/pdf", wordCount: 300, text: "خطة علاجية للطالبات الضعيفات في الرياضيات" })),
      doc({ path: "أ.سلمى الهويدي/حصر الضعف و الخطط العلاجية", name: "حصر الضعف علوم.pdf", mime: "application/pdf", wordCount: 120, text: "حصر الضعف" }),
      doc({ path: "أ.وجدان الغصون/حصر الضعف و الخطط العلاجية", name: "IMG_1.jpg" }),
      doc({ path: "أ.وجدان الغصون/حصر الضعف و الخطط العلاجية", name: "IMG_2.jpg" }),
      // معلمة في مجلد الثانوي تدرّس المتوسط
      doc({ path: "أ.فوزية القرني/حصر الضعف و الخطط العلاجية", name: "خطة علاجية لغتي ثالث متوسط.pdf", mime: "application/pdf", wordCount: 200, text: "خطة علاجية" }),
      doc({ path: "أ.فوزية القرني/النمو المهني", name: "شهادة حضور دورة التعلم النشط.pdf", mime: "application/pdf", wordCount: 60, text: "شهادة حضور دورة تدريبية" }),
    ];
    const out = propose(docs, indicators, schools, { perIndicator: 4 });
    const secRemedial = out.filter((p) => p.nodeId === "n2-1-1-1" && p.schoolId === SEC);
    const teachers = secRemedial.map((p) => p.teacher);
    // أفضل معلمة لا تأخذ كل المقاعد
    expect(teachers.filter((t) => t === "هند التويمان").length).toBeLessThanOrEqual(2);
    expect(new Set(teachers).size).toBeGreaterThanOrEqual(3);
    // صورتا الفعالية نفسها لا تُقترحان معا
    expect(secRemedial.filter((p) => p.teacher === "وجدان الغصون").length).toBeLessThanOrEqual(1);
    // ملف المتوسط من مجلد الثانوي يذهب للمتوسطة فقط
    const mid = out.filter((p) => p.schoolId === MID);
    expect(mid.some((p) => p.teacher === "فوزية القرني" && p.nodeId === "n2-1-1-1")).toBe(true);
    expect(secRemedial.some((p) => p.teacher === "فوزية القرني")).toBe(false);
    // النمو المهني
    expect(out.some((p) => p.nodeId === "n1-4-1-5")).toBe(true);
    expect(out.every((p) => p.why.startsWith("مبررات الاختيار"))).toBe(true);
  });

  it("لا يقترح المكرر ولا ما سبق ربطه، ولا نتائج الاختبارات الوطنية", () => {
    const a = doc({ path: "أ.نورة/حصر الضعف و الخطط العلاجية", name: "خطة علاجية.pdf", wordCount: 100 });
    const b = doc({ path: "أ.نورة/حصر الضعف و الخطط العلاجية", name: "خطة علاجية نسخة.pdf", wordCount: 100, duplicateOf: a.id });
    const out = propose([a, b], [...indicators, ind("3-1-1-2", "يحقق المتعلمون نتائج مرتفعة في الرياضيات")], schools, {
      existing: new Set([`${a.id}|n2-1-1-1|${SEC}`]),
    });
    expect(out.find((p) => p.documentId === b.id)).toBeUndefined();
    expect(out.find((p) => p.documentId === a.id && p.nodeId === "n2-1-1-1")).toBeUndefined();
    expect(out.find((p) => p.nodeId === "n3-1-1-2")).toBeUndefined();
  });

  it("المجلد المشترك يخص المدرستين", () => {
    const shared = doc({ path: "الخطط", name: "الخطة التشغيلية 1448.pdf", rootSchoolId: null, teacherFromRoot: false, wordCount: 500, mime: "application/pdf" });
    const out = propose([shared], [ind("1-1-1-1", "تضع المدرسة خطة تشغيلية")], schools);
    expect(out.map((p) => p.schoolId).sort()).toEqual([MID, SEC].sort());
  });
});
