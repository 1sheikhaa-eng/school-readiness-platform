import type { EvidenceInput, IndicatorScore } from "../scoring/types";

export interface GapSuggestion {
  key: string;
  gap_type: string;
  title: string;
  what_is_missing: string;
  why_it_matters: string;
  remediation: string;
  completion_evidence: string;
  impact_verification: string;
  severity: number;
}

const DIM_TO_GAP: Record<string, { type: string; title: string; remediation: string }> = {
  planning: { type: "planning", title: "لا يوجد إثبات كاف للتخطيط", remediation: "إعداد خطة بخط أساس ومستهدف ومسؤول وجدول زمني واعتمادها" },
  implementation: { type: "execution", title: "لا يوجد إثبات كاف للتنفيذ الفعلي", remediation: "توثيق التنفيذ الفعلي (سجلات، عينات، ملاحظات ميدانية) لا الاكتفاء بالتقارير" },
  coverage: { type: "inclusion", title: "لا يثبت الشمول لجميع الفئات المستهدفة", remediation: "تحديد الفئات والصفوف غير المشمولة وتوسيع التطبيق أو توثيقه" },
  measurement: { type: "data", title: "لا توجد بيانات قياس كافية", remediation: "تصميم أداة قياس ومحكات واضحة وجمع البيانات وفق خطة" },
  impact: { type: "impact_measurement", title: "لا يوجد إثبات للأثر", remediation: "قياس قبلي وبعدي أو مقارنة زمنية تسمح بالتحقق من التغير، مع بيان حدود الاستنتاج" },
  compliance: { type: "compliance", title: "متطلب امتثال غير مثبت", remediation: "استكمال المتطلب النظامي وتوثيقه من مصدره الرسمي" },
  other: { type: "documentation", title: "متطلب إثبات غير مستوفى", remediation: "استكمال الشاهد المطلوب" },
};

/**
 * يقترح فجوات من نتيجة التحليل. الاقتراحات لا تُسجل تلقائيا؛ يعتمدها المراجع.
 * لا يُدّعى سبب جذري: يُترك كفرضية تحتاج تحقق.
 */
export function suggestGaps(
  score: IndicatorScore,
  requirements: { id: string; description: string; dimension: string }[],
  evidence: EvidenceInput[],
  isCritical: boolean,
): GapSuggestion[] {
  const out: GapSuggestion[] = [];
  const counted = new Set(score.countedEvidence);
  const covering = evidence.filter((e) => counted.has(e.id) && ["primary_strong", "supporting", "partially_accepted"].includes(e.classification));
  const sev = (base: number) => Math.min(4, base + (isCritical ? 1 : 0));

  for (const r of requirements) {
    if (covering.some((e) => e.requirementIds.includes(r.id))) continue;
    const m = DIM_TO_GAP[r.dimension] ?? DIM_TO_GAP.other;
    out.push({
      key: `req:${r.id}`,
      gap_type: m.type,
      title: `${m.title}: ${r.description}`,
      what_is_missing: `لا يوجد شاهد معتمد يغطي المتطلب «${r.description}».`,
      why_it_matters: "عدم وجود الشاهد يعني عدم كفاية الإثبات، ولا يثبت بالضرورة غياب الممارسة؛ يلزم التحقق.",
      remediation: m.remediation,
      completion_evidence: `شاهد معتمد يغطي «${r.description}» مع تحديد الصفحة.`,
      impact_verification: r.dimension === "impact" ? "مقارنة النتائج بخط الأساس بعد التطبيق" : "إعادة تقويم المؤشر بعد اعتماد الشاهد",
      severity: sev(r.dimension === "compliance" || r.dimension === "impact" ? 3 : 2),
    });
  }
  if (score.flags.includes("judgment_without_evidence") || score.flags.includes("zero_without_evidence")) {
    out.push({
      key: "judgment",
      gap_type: "documentation",
      title: "حكم على الممارسة غير مدعوم بشاهد معتمد",
      what_is_missing: "أُدخل تقدير للممارسة دون شاهد داعم معتمد.",
      why_it_matters: "لا يصدر حكم دون دليل قابل للتحقق.",
      remediation: "ربط شواهد داعمة ومراجعتها واعتمادها، أو تغيير الحالة إلى «أدلة غير كافية».",
      completion_evidence: "شاهد داعم معتمد واحد على الأقل",
      impact_verification: "إعادة احتساب درجة تحقق الممارسة",
      severity: sev(2),
    });
  }
  if (score.flags.includes("single_source_type")) {
    out.push({
      key: "triangulation",
      gap_type: "data",
      title: "الأدلة من نوع مصدر واحد (وثائق فقط)",
      what_is_missing: "لا يوجد تحقق متقاطع من مصدر آخر (ملاحظة، مقابلة، استبانة، بيانات أداء).",
      why_it_matters: "التقرير الذاتي لا يغني عن التحقق الميداني، والمقيّم يتحقق من الممارسة لا من الوثيقة.",
      remediation: "إجراء ملاحظة ميدانية أو مقابلة أو تحليل بيانات أداء للمؤشر وتوثيق نتائجها.",
      completion_evidence: "نتائج أداة تحقق ميداني مرتبطة بالمؤشر",
      impact_verification: "ارتفاع درجة الثقة في الحكم",
      severity: sev(1),
    });
  }
  return out;
}
