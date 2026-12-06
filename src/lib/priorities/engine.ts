/**
 * محرك «ما الذي يحتاج تدخلي الآن؟»
 * يحوّل الحالة الفعلية إلى أولويات مرتبة، لكل منها سبب الأولوية والإجراء المطلوب،
 * ويجمع البنود المتشابهة بدلا من سرد تنبيهات متكررة.
 */

export interface GapIn {
  id: string;
  title: string;
  severity: number; // 1..4
  urgency: number;
  impact: number;
  isCriticalIndicator: boolean;
  dueDate: string | null;
  status: string;
  ownerName: string | null;
  schoolName: string;
  indicatorLabel: string;
}
export interface TaskIn {
  id: string;
  title: string;
  dueDate: string | null;
  status: string;
  ownerName: string | null;
}
export interface PriorityInput {
  today: string; // YYYY-MM-DD
  visitDate: string | null;
  gaps: GapIn[];
  tasks: TaskIn[];
  evidenceAwaitingReview: { id: string; createdAt: string }[];
  evidenceAwaitingApproval: { id: string; createdAt: string }[];
  evidenceNeedsRereview: { id: string; indicatorLabel: string; documentName: string }[];
  criticalIndicatorsNotAssessed: { nodeId: string; label: string; schoolName: string }[];
  indicatorsWithoutOwner: number;
  inaccessibleDocuments: number;
  impactMissingIndicators: number;
  assessedRatio: number | null; // %
}

export interface PriorityItem {
  key: string;
  score: number;
  title: string;
  why: string;
  action: string;
  href: string;
  severity: "critical" | "high" | "medium";
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function computePriorities(input: PriorityInput, limit = 8): PriorityItem[] {
  const out: PriorityItem[] = [];
  const daysToVisit = input.visitDate ? daysBetween(input.today, input.visitDate) : null;
  const visitSoon = daysToVisit !== null && daysToVisit >= 0 && daysToVisit <= 30;
  const visitBoost = visitSoon ? 1 + (30 - (daysToVisit as number)) / 30 : 1;

  // الفجوات المفتوحة: الخطورة × الإلحاح × الأثر، ومضاعفة للمؤشرات الحرجة والمتأخرة
  for (const g of input.gaps.filter((x) => ["open", "in_progress"].includes(x.status))) {
    const overdue = g.dueDate ? daysBetween(g.dueDate, input.today) : null;
    let score = g.severity * g.urgency * g.impact; // 1..64
    if (g.isCriticalIndicator) score *= 1.6;
    if (overdue !== null && overdue > 0) score *= 1.3;
    if (!g.ownerName) score *= 1.2;
    score *= visitBoost;
    const reasons = [
      g.isCriticalIndicator ? "مؤشر حرج (سلامة أو حماية أو امتثال)" : null,
      `خطورة ${g.severity}/4 وإلحاح ${g.urgency}/4 وأثر ${g.impact}/4`,
      overdue !== null && overdue > 0 ? `متأخرة ${overdue} يوما عن موعدها` : null,
      !g.ownerName ? "بلا مسؤول محدد" : null,
      visitSoon ? `الزيارة بعد ${daysToVisit} يوما` : null,
    ].filter(Boolean);
    out.push({
      key: `gap:${g.id}`,
      score,
      title: `${g.title} — ${g.schoolName}`,
      why: `${g.indicatorLabel}: ${reasons.join("، ")}`,
      action: !g.ownerName ? "إسناد مسؤول وموعد للمعالجة" : "متابعة خطة المعالجة مع المسؤول والتحقق من الشاهد",
      href: `/gaps/${g.id}`,
      severity: g.isCriticalIndicator || score >= 40 ? "critical" : score >= 18 ? "high" : "medium",
    });
  }

  // المؤشرات الحرجة غير المقوّمة (مجمعة)
  if (input.criticalIndicatorsNotAssessed.length) {
    const n = input.criticalIndicatorsNotAssessed.length;
    out.push({
      key: "critical-unassessed",
      score: 45 * visitBoost + n,
      title: `${n} مؤشرا حرجا لم يثبت تقويمه`,
      why: `مؤشرات السلامة والحماية والامتثال لا يجوز أن يخفيها المتوسط. أمثلة: ${input.criticalIndicatorsNotAssessed
        .slice(0, 3)
        .map((c) => `${c.label} (${c.schoolName})`)
        .join("، ")}`,
      action: "تكليف فريق المجال بجمع الشواهد والتحقق الميداني لهذه المؤشرات أولا",
      href: "/indicators?filter=critical-unassessed",
      severity: "critical",
    });
  }

  // المهام المتأخرة (مجمعة حسب المسؤول)
  const overdueTasks = input.tasks.filter(
    (t) => t.dueDate && !["done", "cancelled"].includes(t.status) && daysBetween(t.dueDate, input.today) > 0,
  );
  if (overdueTasks.length) {
    const byOwner = new Map<string, number>();
    for (const t of overdueTasks) byOwner.set(t.ownerName ?? "بلا مسؤول", (byOwner.get(t.ownerName ?? "بلا مسؤول") ?? 0) + 1);
    const top = [...byOwner.entries()].sort((a, b) => b[1] - a[1]);
    const concentrated = top[0][1] / overdueTasks.length >= 0.6 && overdueTasks.length >= 3;
    out.push({
      key: "overdue-tasks",
      score: Math.min(40, 8 + overdueTasks.length * 2) * visitBoost,
      title: `${overdueTasks.length} مهمة متأخرة`,
      why:
        top.slice(0, 3).map(([o, c]) => `${o}: ${c}`).join("، ") +
        (concentrated ? ". التأخر متركز لدى شخص واحد، وهذا خطر تشغيلي" : ""),
      action: concentrated ? "إعادة توزيع المهام أو دعم المسؤول المتعثر" : "مراجعة أسباب التأخر مع المسؤولين وتحديث المواعيد",
      href: "/tasks?filter=overdue",
      severity: overdueTasks.length >= 5 ? "high" : "medium",
    });
  }

  // شواهد تغيرت بعد اعتمادها
  if (input.evidenceNeedsRereview.length) {
    out.push({
      key: "rereview",
      score: 30 + input.evidenceNeedsRereview.length,
      title: `${input.evidenceNeedsRereview.length} شاهدا معتمدا تغيرت وثيقته`,
      why: `الأحكام المبنية عليها لم تعد مضمونة. مثال: ${input.evidenceNeedsRereview[0].documentName} (${input.evidenceNeedsRereview[0].indicatorLabel})`,
      action: "مراجعة النسخة الجديدة وإعادة اعتماد الشاهد أو رفضه",
      href: "/evidence?filter=rereview",
      severity: "high",
    });
  }

  // اعتمادات بانتظاري
  const oldApprovals = input.evidenceAwaitingApproval.filter((e) => daysBetween(e.createdAt.slice(0, 10), input.today) >= 3);
  if (input.evidenceAwaitingApproval.length) {
    out.push({
      key: "approvals",
      score: 12 + input.evidenceAwaitingApproval.length + oldApprovals.length * 2,
      title: `${input.evidenceAwaitingApproval.length} شاهدا مراجعا بانتظار الاعتماد`,
      why: oldApprovals.length ? `${oldApprovals.length} منها ينتظر منذ 3 أيام أو أكثر` : "روجعت وتنتظر قرار الاعتماد",
      action: "اعتماد الشواهد أو إعادتها بملاحظات",
      href: "/evidence?filter=awaiting-approval",
      severity: "medium",
    });
  }
  if (input.evidenceAwaitingReview.length >= 5) {
    out.push({
      key: "reviews",
      score: 8 + input.evidenceAwaitingReview.length / 2,
      title: `${input.evidenceAwaitingReview.length} شاهدا بانتظار المراجعة`,
      why: "تراكم المراجعة يؤخر احتساب الأدلة في الجاهزية",
      action: "توزيع المراجعة على المراجعين الداخليين",
      href: "/evidence?filter=awaiting-review",
      severity: "medium",
    });
  }

  if (input.indicatorsWithoutOwner > 0) {
    out.push({
      key: "owners",
      score: 10 + Math.min(20, input.indicatorsWithoutOwner),
      title: `${input.indicatorsWithoutOwner} مؤشرا بلا مسؤول متابعة`,
      why: "المؤشر بلا مسؤول لا يتابعه أحد فعليا",
      action: "إسناد مسؤولة لكل مؤشر في كل مدرسة",
      href: "/indicators?filter=unowned",
      severity: "medium",
    });
  }

  if (input.impactMissingIndicators > 0) {
    out.push({
      key: "impact",
      score: 14 + Math.min(16, input.impactMissingIndicators),
      title: `${input.impactMissingIndicators} مؤشرا مقوّما دون إثبات أثر`,
      why: "تنفيذ الممارسة لا يعني تحقق أثرها؛ المقيّم سيسأل عن النتائج",
      action: "تحديد أداة قياس أثر وخط أساس لكل مؤشر",
      href: "/indicators?filter=no-impact",
      severity: "medium",
    });
  }

  if (input.inaccessibleDocuments > 0) {
    out.push({
      key: "inaccessible",
      score: 10 + Math.min(10, input.inaccessibleDocuments),
      title: `${input.inaccessibleDocuments} ملفا يتعذر الوصول إليه`,
      why: "هذه الملفات غير قابلة للتحقق ولا تُحتسب، وقد تكون شواهد مهمة",
      action: "مراجعة صلاحيات المشاركة في Drive لهذه الملفات",
      href: "/evidence?filter=inaccessible",
      severity: "medium",
    });
  }

  if (input.assessedRatio !== null && input.assessedRatio < 50) {
    out.push({
      key: "coverage",
      score: 20 * visitBoost,
      title: `لم يُقوَّم سوى ${input.assessedRatio}% من المؤشرات`,
      why: "الجاهزية المعروضة محدودة الدلالة ما دامت أغلب المؤشرات غير مقوّمة",
      action: "وضع خطة زمنية لتقويم المؤشرات المتبقية وتوزيعها على الفريق",
      href: "/indicators?filter=not-evaluated",
      severity: "high",
    });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit).map((i) => ({ ...i, score: Math.round(i.score * 10) / 10 }));
}
