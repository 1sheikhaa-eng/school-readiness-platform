import { describe, expect, it } from "vitest";
import { aggregate, aggregateComplex, type ScoredIndicator } from "./aggregate";
import { evidenceQuality, scoreIndicator } from "./indicator";
import type { AssessmentInput, EvidenceInput, RequirementInput } from "./types";

const fullQuality = { authenticity: 4, relevance: 4, completeness: 4, recency: 4, coverage: 4, content: 4, source_clarity: 4, implementation: 4, impact: 4, consistency: 4 };
const weakQuality = { authenticity: 1, relevance: 1, completeness: 1, recency: 1, coverage: 1, content: 1, source_clarity: 1, implementation: 1, impact: 0, consistency: 1 };

const ev = (over: Partial<EvidenceInput> = {}): EvidenceInput => ({
  id: Math.random().toString(36).slice(2),
  documentId: Math.random().toString(36).slice(2),
  classification: "primary_strong",
  status: "approved",
  needsRereview: false,
  requirementIds: ["r1"],
  quality: fullQuality,
  extractionConfidence: 1,
  sourceKind: "document",
  ...over,
});

const reqs: RequirementInput[] = [
  { id: "r1", weight: 1 },
  { id: "r2", weight: 1 },
];

const asm = (over: Partial<AssessmentInput> = {}): AssessmentInput => ({
  state: "estimated",
  practiceLevel: 3,
  impactApplicable: true,
  impactLevel: 2,
  isCritical: false,
  openCriticalGaps: 0,
  contradictionsCount: 0,
  ...over,
});

describe("اكتمال الشواهد ≠ تحقق المؤشر", () => {
  it("رفع ملف دون تقدير للممارسة لا ينتج جاهزية مرتفعة", () => {
    const s = scoreIndicator(asm({ state: "not_evaluated", practiceLevel: null, impactLevel: null }), reqs, [
      ev({ requirementIds: ["r1", "r2"] }),
    ]);
    expect(s.completeness.value).toBe(100);
    expect(s.practice.value).toBeNull();
    expect(s.impact.value).toBeNull();
    // 0.2×100 + 0.2×100 + 0 + 0 = 40
    expect(s.readiness.value).toBe(40);
    expect(s.readiness.coverage).toBe(40);
  });

  it("الشاهد غير المعتمد لا يُحتسب", () => {
    const s = scoreIndicator(asm(), reqs, [ev({ status: "reviewed" })]);
    expect(s.completeness.value).toBe(0);
    expect(s.effectiveState).toBe("insufficient_evidence");
    expect(s.excludedEvidence[0].reason).toContain("غير معتمد");
  });

  it("تقدير الممارسة دون شاهد داعم يتحول إلى أدلة غير كافية", () => {
    const s = scoreIndicator(asm(), reqs, []);
    expect(s.effectiveState).toBe("insufficient_evidence");
    expect(s.practice.value).toBeNull();
    expect(s.flags).toContain("judgment_without_evidence");
  });

  it("لا اكتمال مزيفا عند غياب متطلبات الإثبات", () => {
    const s = scoreIndicator(asm(), [], [ev()]);
    expect(s.completeness.value).toBeNull();
    expect(s.flags).toContain("no_requirements");
  });
});

describe("التكرار لا يضاعف القيمة", () => {
  it("الوثيقة نفسها مرتبطة مرتين تُحتسب مرة", () => {
    const doc = "same-doc";
    const s = scoreIndicator(asm(), reqs, [ev({ documentId: doc }), ev({ documentId: doc, requirementIds: ["r2"] })]);
    expect(s.countedEvidence).toHaveLength(1);
    expect(s.completeness.value).toBe(50);
  });
  it("الشاهد المصنف مكررا يُستبعد", () => {
    const s = scoreIndicator(asm(), reqs, [ev(), ev({ classification: "duplicate", requirementIds: ["r2"] })]);
    expect(s.completeness.value).toBe(50);
  });
});

describe("حالة معقدة: عدد كبير من الشواهد الضعيفة", () => {
  it("كثرة الشواهد الضعيفة لا ترفع الجودة ولا الاكتمال", () => {
    const many = Array.from({ length: 40 }, () =>
      ev({ classification: "needs_completion", quality: weakQuality, requirementIds: ["r1", "r2"] }),
    );
    const s = scoreIndicator(asm({ practiceLevel: 1, impactLevel: 0 }), reqs, many);
    expect(s.completeness.value).toBe(0 + 25); // رصيد needs_completion = 0.25 لكل متطلب
    expect(s.quality.value).toBeNull(); // needs_completion ليست داعمة
    expect(s.effectiveState).toBe("insufficient_evidence");
  });
});

describe("حالة معقدة: شاهد قوي يتعارض مع نتيجة ميدانية", () => {
  it("التناقض يخفض الثقة بوضوح", () => {
    const clean = scoreIndicator(asm(), reqs, [ev({ requirementIds: ["r1", "r2"] }), ev({ sourceKind: "observation", requirementIds: ["r2"] })]);
    const contradicted = scoreIndicator(asm({ contradictionsCount: 2 }), reqs, [
      ev({ requirementIds: ["r1", "r2"] }),
      ev({ sourceKind: "observation", requirementIds: ["r2"] }),
    ]);
    expect((clean.confidence.value as number) - (contradicted.confidence.value as number)).toBe(30);
  });
  it("الأدلة من نوع مصدر واحد تُعلَّم بحاجة لتحقق متقاطع", () => {
    const s = scoreIndicator(asm(), reqs, [ev()]);
    expect(s.flags).toContain("single_source_type");
  });
});

describe("المؤشرات الحرجة", () => {
  it("فجوة حرجة مفتوحة تسقف الجاهزية", () => {
    const s = scoreIndicator(asm({ isCritical: true, openCriticalGaps: 1, practiceLevel: 4, impactLevel: 4 }), reqs, [
      ev({ requirementIds: ["r1", "r2"] }),
    ]);
    expect(s.readiness.value).toBe(50);
    expect(s.readiness.capped).toBe(true);
  });
  it("صفر مثبت دون شاهد يتحول إلى أدلة غير كافية", () => {
    const s = scoreIndicator(asm({ state: "proven_zero", practiceLevel: 0 }), reqs, []);
    expect(s.effectiveState).toBe("insufficient_evidence");
  });
});

describe("التجميع", () => {
  const mk = (nodeId: string, value: number | null, state: ScoredIndicator["score"]["effectiveState"] = "estimated", isCritical = false): ScoredIndicator => ({
    nodeId,
    label: nodeId,
    isCritical,
    score: {
      state,
      effectiveState: state,
      readiness: { value, numerator: 0, denominator: 0, formula: "", coverage: 100, capped: false },
    } as ScoredIndicator["score"],
  });

  it("حالة معقدة: مؤشر يفتقر إلى البيانات لا يُستبعد بما يرفع النتيجة", () => {
    const a = aggregate([mk("a", 90), mk("b", 90), mk("c", null, "data_unavailable")]);
    expect(a.conservative).toBe(60);
    expect(a.assessedOnly).toBe(90);
    expect(a.assessedRatio).toBe(66.7);
  });

  it("غير المنطبق يُستبعد من المقام صراحة", () => {
    const a = aggregate([mk("a", 80), mk("b", null, "not_applicable")]);
    expect(a.applicable).toBe(1);
    expect(a.conservative).toBe(80);
  });

  it("متوسط مرتفع لا يخفي مؤشرا حرجا ضعيفا", () => {
    const a = aggregate([mk("a", 95), mk("b", 95), mk("c", 95), mk("safety", 40, "estimated", true)]);
    expect(a.conservative).toBeGreaterThan(80);
    expect(a.conditional).toBe(true);
    expect(a.criticalConcerns[0].nodeId).toBe("safety");
  });

  it("حالة معقدة: مدرسة مرتفعة الأداء لا تخفي مدرسة منخفضة", () => {
    const high = aggregate([mk("a", 92), mk("b", 90)]);
    const low = aggregate([mk("a", 45), mk("b", 50)]);
    const c = aggregateComplex([
      { schoolId: "A", schoolName: "مدرسة أ", agg: high },
      { schoolId: "B", schoolName: "مدرسة ب", agg: low },
    ]);
    expect(c.lowSchools.map((s) => s.schoolId)).toEqual(["B"]);
    expect(c.conditional).toBe(true);
    expect(c.explanation).toContain("مدرسة ب");
  });
});

describe("جودة الشاهد", () => {
  it("لا تُحسب الجودة إذا قُيّم أقل من الحد الأدنى من المعايير", () => {
    expect(evidenceQuality(ev({ quality: { relevance: 4, authenticity: 4 } })).value).toBeNull();
  });
  it("الجودة الكاملة = 100", () => {
    expect(evidenceQuality(ev()).value).toBe(100);
  });
});
