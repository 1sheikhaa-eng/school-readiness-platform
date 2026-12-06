import { DEFAULT_SCORING_CONFIG } from "./config";
import type { AssessmentState, IndicatorScore, ScoringConfig } from "./types";

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface ScoredIndicator {
  nodeId: string;
  label: string;
  isCritical: boolean;
  score: IndicatorScore;
}

export interface GroupAggregate {
  total: number;
  applicable: number;
  byState: Record<AssessmentState, number>;
  /** متوسط محافظ: المؤشرات غير المقوّمة تُحتسب صفرا */
  conservative: number | null;
  /** متوسط المؤشرات المقوّمة فقط (يُعرض دائما مع نسبة التقويم) */
  assessedOnly: number | null;
  assessedRatio: number;
  weakest: { nodeId: string; label: string; value: number | null } | null;
  criticalConcerns: { nodeId: string; label: string; reason: string }[];
  conditional: boolean;
  explanation: string;
}

const STATES: AssessmentState[] = [
  "not_evaluated",
  "insufficient_evidence",
  "data_unavailable",
  "proven_zero",
  "estimated",
  "not_applicable",
];

export function aggregate(items: ScoredIndicator[], cfg: ScoringConfig = DEFAULT_SCORING_CONFIG): GroupAggregate {
  const byState = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<AssessmentState, number>;
  for (const i of items) byState[i.score.effectiveState]++;
  const applicableItems = items.filter((i) => i.score.effectiveState !== "not_applicable");
  const applicable = applicableItems.length;
  const assessed = applicableItems.filter((i) => ["estimated", "proven_zero"].includes(i.score.effectiveState));

  const conservative = applicable
    ? round1(applicableItems.reduce((a, i) => a + (i.score.readiness.value ?? 0), 0) / applicable)
    : null;
  const assessedOnly = assessed.length
    ? round1(assessed.reduce((a, i) => a + (i.score.readiness.value ?? 0), 0) / assessed.length)
    : null;

  let weakest: GroupAggregate["weakest"] = null;
  for (const i of applicableItems) {
    const v = i.score.readiness.value ?? 0;
    if (!weakest || v < (weakest.value ?? 0)) weakest = { nodeId: i.nodeId, label: i.label, value: v };
  }

  // ضوابط تمنع المتوسطات من إخفاء الفجوات الحرجة
  const criticalConcerns: GroupAggregate["criticalConcerns"] = [];
  for (const i of applicableItems.filter((x) => x.isCritical)) {
    const v = i.score.readiness.value;
    if (!["estimated"].includes(i.score.effectiveState)) {
      criticalConcerns.push({ nodeId: i.nodeId, label: i.label, reason: "مؤشر حرج غير مثبت التحقق" });
    } else if (i.score.readiness.capped) {
      criticalConcerns.push({ nodeId: i.nodeId, label: i.label, reason: i.score.readiness.capReason ?? "فجوة حرجة" });
    } else if (v !== null && v < cfg.criticalThreshold) {
      criticalConcerns.push({ nodeId: i.nodeId, label: i.label, reason: `جاهزية ${v}% أقل من الحد ${cfg.criticalThreshold}%` });
    }
  }

  const assessedRatio = applicable ? round1((assessed.length / applicable) * 100) : 0;
  return {
    total: items.length,
    applicable,
    byState,
    conservative,
    assessedOnly,
    assessedRatio,
    weakest,
    criticalConcerns,
    conditional: criticalConcerns.length > 0,
    explanation:
      `قُوِّم ${assessed.length} من ${applicable} مؤشرا منطبقا (${assessedRatio}%). ` +
      `المتوسط المحافظ يحتسب غير المقوّم صفرا؛ ومتوسط المقوّم فقط لا يمثل المجموعة كاملة.`,
  };
}

export interface SchoolAggregate {
  schoolId: string;
  schoolName: string;
  agg: GroupAggregate;
}

/** تجميع المجمع: لا يُخفى ضعف مدرسة داخل متوسط المجمع */
export function aggregateComplex(schools: SchoolAggregate[], cfg: ScoringConfig = DEFAULT_SCORING_CONFIG) {
  const withValues = schools.filter((s) => s.agg.conservative !== null);
  const mean = withValues.length
    ? round1(withValues.reduce((a, s) => a + (s.agg.conservative as number), 0) / withValues.length)
    : null;
  const values = withValues.map((s) => s.agg.conservative as number);
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  const masked = mean === null
    ? []
    : withValues
        .filter((s) => (s.agg.conservative as number) <= mean - cfg.schoolMaskingGap || s.agg.conservative! < cfg.criticalThreshold)
        .map((s) => ({ schoolId: s.schoolId, schoolName: s.schoolName, value: s.agg.conservative as number }));
  return {
    mean,
    min,
    max,
    spread: min !== null && max !== null ? round1(max - min) : null,
    lowSchools: masked,
    conditional: schools.some((s) => s.agg.conditional) || masked.length > 0,
    explanation:
      masked.length > 0
        ? `متوسط المجمع ${mean}% لا يعكس وضع ${masked.map((m) => `${m.schoolName} (${m.value}%)`).join("، ")}`
        : `متوسط المجمع ${mean ?? "—"}% بمدى ${min ?? "—"}–${max ?? "—"}%`,
  };
}
