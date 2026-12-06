import type { ScoringConfig } from "./types";

/**
 * الإعداد الافتراضي للأوزان الداخلية.
 * تنبيه: هذه أوزان تشخيصية داخلية قابلة للتعديل من جدول scoring_configs،
 * وليست أوزانا رسمية لهيئة تقويم التعليم والتدريب ولا تُعرض على أنها كذلك.
 */
export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  label: "الإعداد الداخلي الافتراضي (غير رسمي)",
  readinessWeights: { completeness: 0.2, quality: 0.2, practice: 0.35, impact: 0.25 },
  qualityCriteriaWeights: {
    authenticity: 1,
    relevance: 1.5,
    completeness: 1,
    recency: 1,
    coverage: 1,
    content: 1,
    source_clarity: 0.5,
    implementation: 1.5,
    impact: 1.5,
    consistency: 1,
  },
  // مقدار ما يسهم به الشاهد في استيفاء متطلب بحسب تصنيفه
  classCredit: {
    primary_strong: 1,
    supporting: 0.75,
    partially_accepted: 0.5,
    needs_completion: 0.25,
    insufficient: 0,
    duplicate: 0,
    contradictory: 0,
    outdated: 0,
    unrelated: 0,
    unverifiable: 0,
  },
  minRatedCriteria: 5,
  criticalCap: 50,
  criticalThreshold: 60,
  schoolMaskingGap: 15,
};
