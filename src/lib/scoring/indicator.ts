import { DEFAULT_SCORING_CONFIG } from "./config";
import {
  QUALITY_CRITERIA,
  type AssessmentInput,
  type Dimension,
  type EvidenceInput,
  type IndicatorScore,
  type RequirementInput,
  type ScoringConfig,
} from "./types";

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

const PART_LABELS: Record<string, string> = { completeness: "الاكتمال", quality: "الجودة", practice: "الممارسة", impact: "الأثر" };

const SUPPORTING_CLASSES = new Set(["primary_strong", "supporting", "partially_accepted"]);

/** جودة شاهد واحد (0..100) أو null إن لم يُقيَّم عدد كاف من المعايير */
export function evidenceQuality(e: EvidenceInput, cfg: ScoringConfig = DEFAULT_SCORING_CONFIG) {
  let num = 0;
  let den = 0;
  let rated = 0;
  for (const c of QUALITY_CRITERIA) {
    const v = e.quality[c];
    if (v === null || v === undefined) continue;
    rated++;
    num += (v / 4) * cfg.qualityCriteriaWeights[c];
    den += cfg.qualityCriteriaWeights[c];
  }
  if (rated < cfg.minRatedCriteria || den === 0) return { value: null, rated };
  return { value: round1((num / den) * 100), rated };
}

/**
 * يفرز الشواهد: يُحتسب فقط المعتمد غير المحتاج لإعادة مراجعة، ولا يُضاعف الشاهد
 * المكرر أو الوثيقة نفسها المرتبطة أكثر من مرة.
 */
export function selectCountableEvidence(evidence: EvidenceInput[]) {
  const counted: EvidenceInput[] = [];
  const excluded: { id: string; reason: string }[] = [];
  const seenDocs = new Set<string>();
  for (const e of evidence) {
    if (e.status !== "approved") {
      excluded.push({ id: e.id, reason: "غير معتمد بعد" });
      continue;
    }
    if (e.needsRereview) {
      excluded.push({ id: e.id, reason: "تغيرت الوثيقة بعد الاعتماد وتحتاج إعادة مراجعة" });
      continue;
    }
    if (e.classification === "duplicate") {
      excluded.push({ id: e.id, reason: "شاهد مكرر لا يضيف دليلا مستقلا" });
      continue;
    }
    if (seenDocs.has(e.documentId)) {
      excluded.push({ id: e.id, reason: "الوثيقة نفسها مرتبطة بالمؤشر مسبقا" });
      continue;
    }
    seenDocs.add(e.documentId);
    counted.push(e);
  }
  return { counted, excluded };
}

export function scoreIndicator(
  assessment: AssessmentInput,
  requirements: RequirementInput[],
  evidence: EvidenceInput[],
  cfg: ScoringConfig = DEFAULT_SCORING_CONFIG,
): IndicatorScore {
  const flags: string[] = [];
  const { counted, excluded } = selectCountableEvidence(evidence);
  const supporting = counted.filter((e) => SUPPORTING_CLASSES.has(e.classification));

  const empty = (formula: string, note?: string): Dimension => ({
    value: null,
    numerator: 0,
    denominator: 0,
    formula,
    note,
  });

  if (assessment.state === "not_applicable") {
    const na = empty("—", "غير منطبق");
    return {
      state: "not_applicable",
      effectiveState: "not_applicable",
      completeness: na,
      quality: na,
      practice: na,
      impact: { ...na, applicable: false },
      readiness: { ...na, coverage: 0, capped: false },
      confidence: { ...na, factors: {} },
      countedEvidence: [],
      excludedEvidence: excluded,
      flags,
    };
  }

  // 1) اكتمال الشواهد: مجموع (وزن المتطلب × أعلى رصيد شاهد يغطيه) ÷ مجموع الأوزان
  let completeness: Dimension;
  if (requirements.length === 0) {
    completeness = empty(
      "Σ(وزن المتطلب × رصيد الشاهد) ÷ Σ الأوزان",
      "لم تُحدد متطلبات الإثبات لهذا المؤشر؛ لا يمكن حساب الاكتمال",
    );
    flags.push("no_requirements");
  } else {
    let num = 0;
    let den = 0;
    for (const r of requirements) {
      const best = Math.max(
        0,
        ...counted.filter((e) => e.requirementIds.includes(r.id)).map((e) => cfg.classCredit[e.classification]),
      );
      num += r.weight * best;
      den += r.weight;
    }
    completeness = {
      value: round1((num / den) * 100),
      numerator: round1(num),
      denominator: round1(den),
      formula: "Σ(وزن المتطلب × رصيد أقوى شاهد يغطيه) ÷ Σ أوزان المتطلبات × 100",
    };
  }

  // 2) جودة الشواهد: متوسط جودة الشواهد الداعمة المقيّمة
  const qualities = supporting.map((e) => evidenceQuality(e, cfg).value).filter((v): v is number => v !== null);
  const quality: Dimension =
    qualities.length === 0
      ? empty("متوسط جودة الشواهد الداعمة المقيّمة", "لا توجد شواهد داعمة معتمدة ومقيّمة")
      : {
          value: round1(qualities.reduce((a, b) => a + b, 0) / qualities.length),
          numerator: round1(qualities.reduce((a, b) => a + b, 0)),
          denominator: qualities.length,
          formula: "Σ جودة الشواهد الداعمة ÷ عددها",
        };

  // 3) تحقق الممارسة: لا تقدير دون شاهد داعم معتمد
  let effectiveState = assessment.state;
  let practice: Dimension;
  if (assessment.state === "proven_zero") {
    if (supporting.length === 0) {
      effectiveState = "insufficient_evidence";
      flags.push("zero_without_evidence");
      practice = empty("مستوى الممارسة ÷ 4 × 100", "صفر غير مثبت بشاهد معتمد: يُعامل كأدلة غير كافية");
    } else {
      practice = { value: 0, numerator: 0, denominator: 4, formula: "صفر مثبت بالأدلة" };
    }
  } else if (assessment.state === "estimated" && assessment.practiceLevel !== null) {
    if (supporting.length === 0) {
      effectiveState = "insufficient_evidence";
      flags.push("judgment_without_evidence");
      practice = empty("مستوى الممارسة ÷ 4 × 100", "تقدير دون شاهد داعم معتمد؛ لا يُحتسب");
    } else {
      practice = {
        value: round1((assessment.practiceLevel / 4) * 100),
        numerator: assessment.practiceLevel,
        denominator: 4,
        formula: "مستوى الممارسة ÷ 4 × 100",
      };
    }
  } else {
    practice = empty("مستوى الممارسة ÷ 4 × 100", stateNote(assessment.state));
  }

  // 4) النتائج والأثر
  let impact: Dimension & { applicable: boolean };
  if (!assessment.impactApplicable) {
    impact = { ...empty("—", "قياس الأثر غير منطبق على هذا المؤشر"), applicable: false };
  } else if (effectiveState === "estimated" && assessment.impactLevel !== null) {
    impact = {
      value: round1((assessment.impactLevel / 4) * 100),
      numerator: assessment.impactLevel,
      denominator: 4,
      formula: "مستوى الأثر ÷ 4 × 100",
      applicable: true,
    };
  } else if (effectiveState === "proven_zero") {
    impact = { value: 0, numerator: 0, denominator: 4, formula: "صفر مثبت", applicable: true };
  } else {
    impact = { ...empty("مستوى الأثر ÷ 4 × 100", "لا يوجد إثبات للأثر"), applicable: true };
    if (effectiveState === "estimated") flags.push("no_impact_evidence");
  }

  // 5) الجاهزية الداخلية: المكونات المفقودة تُحتسب صفرا (لا تُستبعد بما يرفع النتيجة)
  const w = cfg.readinessWeights;
  const parts: [string, Dimension, number][] = [
    ["completeness", completeness, w.completeness],
    ["quality", quality, w.quality],
    ["practice", practice, w.practice],
  ];
  if (impact.applicable) parts.push(["impact", impact, w.impact]);
  const wSum = parts.reduce((a, [, , wt]) => a + wt, 0);
  const wKnown = parts.filter(([, d]) => d.value !== null).reduce((a, [, , wt]) => a + wt, 0);
  const rNum = parts.reduce((a, [, d, wt]) => a + (d.value ?? 0) * wt, 0);
  let readinessValue = round1(rNum / wSum);
  let capped = false;
  let capReason: string | undefined;
  if (
    assessment.isCritical &&
    (assessment.openCriticalGaps > 0 || effectiveState !== "estimated") &&
    readinessValue > cfg.criticalCap
  ) {
    capped = true;
    capReason =
      assessment.openCriticalGaps > 0
        ? `مؤشر حرج به ${assessment.openCriticalGaps} فجوة حرجة مفتوحة`
        : "مؤشر حرج غير مثبت التحقق";
    readinessValue = cfg.criticalCap;
    flags.push("critical_cap");
  }
  const readiness = {
    value: wKnown === 0 ? null : readinessValue,
    numerator: round1(rNum),
    denominator: round1(wSum * 100) / 100,
    formula: parts.map(([k, , wt]) => `${wt}×${PART_LABELS[k]}`).join(" + ") + " ÷ مجموع الأوزان (المكوّن المفقود = 0)",
    coverage: round1((wKnown / wSum) * 100),
    capped,
    capReason,
    note: wKnown === 0 ? "لا توجد بيانات كافية لحساب الجاهزية" : undefined,
  };

  // 6) الثقة في الحكم
  const reqCovered =
    requirements.length === 0
      ? 0
      : requirements.filter((r) => supporting.some((e) => e.requirementIds.includes(r.id))).length /
        requirements.length;
  const kinds = new Set(supporting.map((e) => e.sourceKind)).size;
  const diversity = Math.min(1, kinds / 3);
  const extr = supporting.map((e) => e.extractionConfidence).filter((v): v is number => v !== null);
  const extraction = extr.length ? extr.reduce((a, b) => a + b, 0) / extr.length : 0;
  const ratedFraction = supporting.length
    ? supporting.filter((e) => evidenceQuality(e, cfg).value !== null).length / supporting.length
    : 0;
  const penalty = Math.min(45, assessment.contradictionsCount * 15);
  const confRaw = 100 * (0.35 * reqCovered + 0.2 * diversity + 0.2 * extraction + 0.25 * ratedFraction) - penalty;
  const confidence = {
    value: supporting.length === 0 ? 0 : round1(clamp(confRaw)),
    numerator: round1(confRaw),
    denominator: 100,
    formula: "100×(0.35×تغطية المتطلبات + 0.2×تنوع المصادر + 0.2×ثقة الاستخراج + 0.25×نسبة الشواهد المقيّمة) − 15×التناقضات",
    factors: {
      requirementCoverage: round1(reqCovered * 100),
      sourceDiversity: round1(diversity * 100),
      extractionConfidence: round1(extraction * 100),
      ratedEvidence: round1(ratedFraction * 100),
      contradictionPenalty: penalty,
    },
    note: kinds <= 1 && supporting.length > 0 ? "الأدلة من نوع مصدر واحد؛ يلزم تحقق متقاطع" : undefined,
  };
  if (kinds <= 1 && supporting.length > 0) flags.push("single_source_type");

  return {
    state: assessment.state,
    effectiveState,
    completeness,
    quality,
    practice,
    impact,
    readiness,
    confidence,
    countedEvidence: counted.map((e) => e.id),
    excludedEvidence: excluded,
    flags,
  };
}

function stateNote(s: string) {
  switch (s) {
    case "not_evaluated":
      return "لم يتم التقويم";
    case "insufficient_evidence":
      return "أدلة غير كافية";
    case "data_unavailable":
      return "بيانات غير متاحة";
    case "estimated":
      return "لم يُدخل مستوى الممارسة";
    default:
      return s;
  }
}
