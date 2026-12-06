export const ROLE_LABELS: Record<string, string> = {
  complex_principal: "مديرة المجمع",
  school_principal: "مديرة المدرسة",
  quality_lead: "مسؤولة التقويم والجودة",
  team_head: "رئيسة فريق التقويم",
  domain_lead: "مسؤولة المجال",
  team_member: "عضو فريق التقويم",
  teacher: "معلمة",
  internal_reviewer: "مراجع داخلي",
  advisor: "مشرف تربوي / مستشار",
  external_evaluator: "مقيّم خارجي",
  tech_admin: "مسؤول النظام التقني",
};

export const EVIDENCE_CLASS_LABELS: Record<string, string> = {
  primary_strong: "شاهد أساسي قوي",
  supporting: "شاهد داعم",
  partially_accepted: "مقبول جزئيا",
  needs_completion: "يحتاج إلى استكمال",
  insufficient: "غير كاف",
  duplicate: "مكرر",
  contradictory: "متعارض مع بيانات أخرى",
  outdated: "قديم أو خارج النطاق الزمني",
  unrelated: "غير مرتبط بالمؤشر",
  unverifiable: "يتعذر التحقق منه",
};

export const STATE_LABELS: Record<string, string> = {
  not_evaluated: "لم يتم التقويم",
  insufficient_evidence: "أدلة غير كافية",
  data_unavailable: "بيانات غير متاحة",
  proven_zero: "صفر مثبت بالأدلة",
  estimated: "نتيجة تقديرية داخلية",
  not_applicable: "غير منطبق",
};

export const WORKFLOW_LABELS: Record<string, string> = {
  draft: "مسودة",
  in_review: "قيد المراجعة",
  reviewed: "مُراجَع",
  approved: "معتمد",
  returned: "معاد للتعديل",
  rejected: "مرفوض",
};

export const DOC_STATUS_LABELS: Record<string, string> = {
  pending_extraction: "بانتظار الاستخراج",
  extracted: "مستخرج",
  needs_ocr: "يحتاج تعرفا ضوئيا",
  unsupported: "غير مدعوم",
  inaccessible: "يتعذر الوصول (غير قابل للتحقق)",
  deleted: "محذوف / منقول",
  extraction_failed: "فشل الاستخراج",
};

export const GAP_TYPE_LABELS: Record<string, string> = {
  practice: "فجوة ممارسة",
  documentation: "فجوة توثيق",
  data: "فجوة بيانات",
  organizational: "فجوة تنظيمية",
  planning: "فجوة تخطيط",
  execution: "فجوة تنفيذ",
  follow_up: "فجوة متابعة",
  impact_measurement: "فجوة قياس أثر",
  resources: "فجوة موارد",
  compliance: "فجوة امتثال",
  inclusion: "فجوة شمول",
  consistency: "فجوة اتساق بين المدارس أو المراحل",
};

export const GAP_STATUS_LABELS: Record<string, string> = {
  open: "مفتوحة",
  in_progress: "قيد المعالجة",
  resolved_pending_verification: "عولجت وتنتظر التحقق من الأثر",
  verified_closed: "مغلقة بعد التحقق",
  cancelled: "ملغاة",
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  todo: "لم تبدأ",
  in_progress: "قيد التنفيذ",
  blocked: "متعثرة",
  done_pending_evidence: "منجزة بانتظار الشاهد",
  done: "منجزة بشاهد",
  cancelled: "ملغاة",
};

export const DIMENSION_LABELS: Record<string, string> = {
  planning: "التخطيط",
  implementation: "التنفيذ",
  coverage: "الشمول",
  measurement: "القياس",
  impact: "الأثر",
  compliance: "الامتثال",
  other: "أخرى",
};

export const PROVENANCE_LABELS: Record<string, string> = {
  official: "رسمي",
  platform_suggested: "مقترح من المنصة (غير رسمي)",
  school_defined: "داخلي للمجمع",
};

export const QUALITY_LABELS: Record<string, string> = {
  authenticity: "الأصالة وإمكانية التحقق",
  relevance: "الصلة المباشرة بالمؤشر",
  completeness: "الاكتمال",
  recency: "الحداثة والملاءمة الزمنية",
  coverage: "شمول الفئات المستهدفة",
  content: "جودة المحتوى",
  source_clarity: "وضوح المصدر",
  implementation: "إثبات التنفيذ الفعلي",
  impact: "إثبات النتائج والأثر",
  consistency: "الاتساق مع الشواهد الأخرى",
};

export const LEVEL_LABELS: Record<string, string> = { domain: "مجال", standard: "معيار", indicator: "مؤشر" };
