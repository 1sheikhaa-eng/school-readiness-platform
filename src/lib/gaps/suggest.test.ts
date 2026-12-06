import { describe, expect, it } from "vitest";
import { scoreIndicator } from "../scoring/indicator";
import type { EvidenceInput } from "../scoring/types";
import { suggestGaps } from "./suggest";

const ev = (o: Partial<EvidenceInput>): EvidenceInput => ({
  id: "e1", documentId: "d1", classification: "primary_strong", status: "approved", needsRereview: false,
  requirementIds: [], quality: {}, extractionConfidence: 1, sourceKind: "document", ...o,
});

describe("اقتراح الفجوات", () => {
  const reqs = [
    { id: "p", description: "خطة معتمدة", dimension: "planning" },
    { id: "i", description: "قياس قبلي وبعدي", dimension: "impact" },
  ];
  it("المثال المرجعي: تخطيط موثق دون إثبات أثر ينتج فجوة قياس أثر لا فجوة تخطيط", () => {
    const e = [ev({ requirementIds: ["p"] })];
    const score = scoreIndicator({ state: "estimated", practiceLevel: 2, impactApplicable: true, impactLevel: null, isCritical: false, openCriticalGaps: 0, contradictionsCount: 0 }, reqs.map((r) => ({ id: r.id, weight: 1 })), e);
    const g = suggestGaps(score, reqs, e, false);
    expect(g.map((x) => x.gap_type)).toContain("impact_measurement");
    expect(g.map((x) => x.gap_type)).not.toContain("planning");
    expect(g.find((x) => x.gap_type === "impact_measurement")!.why_it_matters).toContain("لا يثبت بالضرورة غياب الممارسة");
  });
  it("المؤشر الحرج يرفع الخطورة", () => {
    const score = scoreIndicator({ state: "not_evaluated", practiceLevel: null, impactApplicable: true, impactLevel: null, isCritical: true, openCriticalGaps: 0, contradictionsCount: 0 }, [{ id: "p", weight: 1 }], []);
    expect(suggestGaps(score, [reqs[0]], [], true)[0].severity).toBe(3);
  });
});
