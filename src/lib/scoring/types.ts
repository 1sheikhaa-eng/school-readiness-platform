// أنواع محرك الدرجات. كل الأوزان هنا داخلية تشخيصية وليست أوزانا رسمية للهيئة.

export type EvidenceClass =
  | "primary_strong"
  | "supporting"
  | "partially_accepted"
  | "needs_completion"
  | "insufficient"
  | "duplicate"
  | "contradictory"
  | "outdated"
  | "unrelated"
  | "unverifiable";

export type AssessmentState =
  | "not_evaluated"
  | "insufficient_evidence"
  | "data_unavailable"
  | "proven_zero"
  | "estimated"
  | "not_applicable";

export type WorkflowStatus = "draft" | "in_review" | "reviewed" | "approved" | "returned" | "rejected";

export const QUALITY_CRITERIA = [
  "authenticity",
  "relevance",
  "completeness",
  "recency",
  "coverage",
  "content",
  "source_clarity",
  "implementation",
  "impact",
  "consistency",
] as const;
export type QualityCriterion = (typeof QUALITY_CRITERIA)[number];
export type QualityRatings = Partial<Record<QualityCriterion, number | null>>;

export type SourceKind = "document" | "observation" | "interview" | "survey" | "performance_data";

export interface EvidenceInput {
  id: string;
  documentId: string;
  classification: EvidenceClass;
  status: WorkflowStatus;
  needsRereview: boolean;
  requirementIds: string[];
  quality: QualityRatings;
  extractionConfidence: number | null; // 0..1
  sourceKind: SourceKind;
}

export interface RequirementInput {
  id: string;
  weight: number;
  description?: string;
}

export interface AssessmentInput {
  state: AssessmentState;
  practiceLevel: number | null; // 0..4
  impactApplicable: boolean;
  impactLevel: number | null; // 0..4
  isCritical: boolean;
  openCriticalGaps: number;
  contradictionsCount: number;
}

export interface ScoringConfig {
  label: string;
  readinessWeights: { completeness: number; quality: number; practice: number; impact: number };
  qualityCriteriaWeights: Record<QualityCriterion, number>;
  classCredit: Record<EvidenceClass, number>;
  minRatedCriteria: number;
  criticalCap: number;
  criticalThreshold: number;
  schoolMaskingGap: number;
}

export interface Dimension {
  value: number | null; // 0..100 أو null عند غياب البيانات
  numerator: number;
  denominator: number;
  formula: string;
  note?: string;
}

export interface IndicatorScore {
  state: AssessmentState;
  /** الحالة الفعلية بعد تطبيق القواعد (قد تتحول التقديرية إلى أدلة غير كافية) */
  effectiveState: AssessmentState;
  completeness: Dimension;
  quality: Dimension;
  practice: Dimension;
  impact: Dimension & { applicable: boolean };
  readiness: Dimension & { coverage: number; capped: boolean; capReason?: string };
  confidence: Dimension & { factors: Record<string, number> };
  countedEvidence: string[];
  excludedEvidence: { id: string; reason: string }[];
  flags: string[];
}
