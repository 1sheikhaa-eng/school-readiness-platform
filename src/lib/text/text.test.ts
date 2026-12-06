import { describe, expect, it } from "vitest";
import { findDuplicates } from "./dedupe";
import { detectLanguage, hamming, normalizeText, relevanceHint, sha256, simhash } from "./normalize";

const longAr =
  "تقرير تنفيذ برنامج تنمية مهارات التفكير العليا لطالبات المرحلة المتوسطة خلال الفصل الدراسي الأول " +
  "تضمن البرنامج ورش عمل للمعلمات وتطبيق استراتيجيات حل المشكلات والتفكير الناقد داخل الصفوف " +
  "وتم قياس مستوى المهارات باختبار قبلي وبعدي على عينة من الطالبات في الصف الثاني المتوسط " +
  "وأظهرت النتائج تحسنا في متوسط الدرجات مع تباين بين الفصول يستدعي متابعة الفصول الأقل أداء " +
  "وأوصى الفريق بتعميم التجربة على المرحلة الثانوية وتوفير أدوات قياس موحدة ومحكات تصحيح واضحة " +
  "مع توثيق عينات من أعمال الطالبات وربط النتائج بالممارسات التدريسية في الملاحظات الصفية الدورية";

describe("تطبيع النص العربي", () => {
  it("يوحد الهمزات والتاء المربوطة والتشكيل والأرقام", () => {
    expect(normalizeText("المدرسةُ أَحْمَد إلى ١٢٣")).toBe("المدرسه احمد الي 123");
  });
  it("يكتشف اللغة", () => {
    expect(detectLanguage(longAr)).toBe("ar");
    expect(detectLanguage("This is an English school improvement plan for the year")).toBe("en");
  });
});

describe("كشف التكرار", () => {
  it("النص نفسه بتنسيق مختلف له البصمة نفسها", () => {
    expect(sha256(normalizeText(longAr))).toBe(sha256(normalizeText(longAr.replace(/ /g, "  ") + "\n")));
  });
  it("تعديل بسيط ينتج بصمة متقاربة، ونص مختلف ينتج بصمة بعيدة", () => {
    const a = simhash(longAr);
    const b = simhash(longAr.replace("الأول", "الثاني"));
    const c = simhash("محضر اجتماع لجنة الأمن والسلامة لمناقشة خطة الإخلاء والتدريب على الطوارئ في المبنى الرئيس ".repeat(6));
    expect(hamming(a, b)).toBeLessThanOrEqual(8);
    expect(hamming(a, c)).toBeGreaterThan(10);
  });
  it("يحتفظ بالأقدم أصلا ويصنف البقية", () => {
    const h = sha256(normalizeText(longAr));
    const dups = findDuplicates([
      { id: "new", firstSeenAt: "2026-02-01", driveMd5: null, contentHash: h, simhash: simhash(longAr), wordCount: 90 },
      { id: "old", firstSeenAt: "2026-01-01", driveMd5: "m1", contentHash: h, simhash: simhash(longAr), wordCount: 90 },
      { id: "copy", firstSeenAt: "2026-03-01", driveMd5: "m1", contentHash: h, simhash: simhash(longAr), wordCount: 90 },
    ]);
    expect(dups.get("new")).toEqual({ of: "old", kind: "exact_text" });
    expect(dups.get("copy")).toEqual({ of: "old", kind: "exact_bytes" });
    expect(dups.has("old")).toBe(false);
  });
  it("الوثائق الفارغة لا تُعد نسخا من بعضها", () => {
    const dups = findDuplicates([
      { id: "a", firstSeenAt: "1", driveMd5: null, contentHash: sha256(""), simhash: null, wordCount: 0 },
      { id: "b", firstSeenAt: "2", driveMd5: null, contentHash: sha256(""), simhash: null, wordCount: 0 },
    ]);
    expect(dups.size).toBe(0);
  });
});

describe("تلميح الصلة", () => {
  it("يطابق كلمات المؤشر رغم اختلاف الهمزات وأل التعريف", () => {
    const r = relevanceHint("تنمية مهارات التفكير العليا", longAr);
    expect(r.score).toBe(100);
  });
});
