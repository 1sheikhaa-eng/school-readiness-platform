import type { Block, DocModel } from "./doc-model";

/**
 * هيكل خطة تشغيلية على الممارسات المعتمدة في التخطيط المدرسي:
 * تحليل واقع مبني على بيانات بمصادرها ← أهداف ذكية (SMART) ← مصفوفة مؤشرات بخط أساس ومستهدف ومصدر ودورية
 * ← خطة عمل بمسؤولة ومخرج لكل إجراء ← مخطط زمني ← مصفوفة مسؤوليات (RACI) ← دورة متابعة (خطط/نفذ/تحقق/حسّن) ← مخاطر.
 * الخانة التي لا يتوفر لها مصدر تُكتب «يُستكمل» ولا تُخترع.
 */
export interface PlanKpi { name: string; baseline: string; target: string; source: string; freq: string; owner: string }
export interface PlanGoal { code: string; text: string; why?: string; kpis: PlanKpi[] }
export interface PlanAction { goal: string; action: string; owner: string; support: string; from: number; to: number; output: string; status?: string }
export interface PlanDoc {
  fileName: string;
  title: string;
  schoolName: string;
  yearLabel: string;
  letterhead?: string[];
  banner?: string;
  glance: [string, string][];              // بطاقة الخطة
  situation: string[][];                   // البند، الواقع، المصدر
  findings: string[];                      // ماذا تقول البيانات
  goals: PlanGoal[];
  actions: PlanAction[];
  months: string[];                        // أسماء الأشهر للمخطط الزمني
  raci: { roles: string[]; rows: { task: string; cells: string[] }[] };
  review: string[][];                      // المستوى، التوقيت، من يراجع، ماذا يُراجع، المخرج
  risks: string[][];                       // الخطر، أثره، الإجراء الوقائي، البديل
  team?: string[][];
  annexes?: { title: string; intro?: string; head: string[]; rows: string[][]; widths?: number[] }[];
  signatures: string[];
  sources: string[];
}

export function renderPlan(p: PlanDoc): DocModel {
  const blocks: Block[] = [];
  const last = p.months.length - 1;
  const m = (i: number) => p.months[Math.max(0, Math.min(i, last))] ?? "";

  blocks.push({ kind: "h", text: "بطاقة الخطة" });
  blocks.push({ kind: "table", head: ["البند", "البيان"], rows: p.glance.map(([a, b]) => [a, b]), widths: [25, 75] });

  blocks.push({ kind: "h", text: "أولا: تحليل الواقع (من أين نبدأ)" });
  blocks.push({ kind: "table", head: ["البند", "واقع مدرستنا", "مصدر المعلومة"], rows: p.situation, widths: [28, 47, 25] });
  if (p.findings.length) blocks.push({ kind: "callout", text: `ماذا تقول البيانات:\n${p.findings.map((f, i) => `${i + 1}. ${f}`).join("\n")}` });

  blocks.push({ kind: "h", text: "ثانيا: الأهداف الذكية (محددة، قابلة للقياس، واقعية، مرتبطة بالواقع، محددة بزمن)" });
  blocks.push({ kind: "table", head: ["الرمز", "الهدف", "لماذا (من التحليل)"], rows: p.goals.map((g) => [g.code, g.text, g.why ?? ""]), widths: [8, 57, 35] });

  blocks.push({ kind: "h", text: "ثالثا: مصفوفة مؤشرات الأداء" });
  blocks.push({
    kind: "table",
    head: ["الهدف", "المؤشر", "خط الأساس", "المستهدف", "مصدر البيانات", "دورية القياس", "المسؤولة"],
    rows: p.goals.flatMap((g) => g.kpis.map((k) => [g.code, k.name, k.baseline, k.target, k.source, k.freq, k.owner])),
    widths: [6, 22, 13, 17, 16, 12, 14],
  });

  blocks.push({ kind: "h", text: "رابعا: خطة العمل التفصيلية" });
  blocks.push({
    kind: "table",
    head: ["م", "الهدف", "الإجراء", "المسؤولة (المنفذة)", "الداعمات", "البداية", "النهاية", "المخرج أو الشاهد", "الحالة"],
    rows: p.actions.map((a, i) => [String(i + 1), a.goal, a.action, a.owner, a.support, m(a.from), m(a.to), a.output, a.status ?? "لم يبدأ"]),
    widths: [4, 6, 24, 13, 12, 8, 8, 17, 8],
  });

  blocks.push({ kind: "h", text: "خامسا: المخطط الزمني" });
  blocks.push({ kind: "gantt", label: "الإجراء", months: p.months.map((x) => x.replace(" (", "\n(")), rows: p.actions.map((a, i) => ({ label: `${i + 1}. ${a.action.length > 55 ? `${a.action.slice(0, 55)}…` : a.action}`, from: a.from, to: a.to })) });

  blocks.push({ kind: "h", text: "سادسا: مصفوفة المسؤوليات (RACI)" });
  blocks.push({ kind: "note", text: "م = مسؤولة عن التنفيذ، ع = معتمِدة ومحاسَبة على النتيجة، س = تُستشار قبل التنفيذ، ط = تُطلَع على النتائج" });
  blocks.push({ kind: "table", head: ["المهمة", ...p.raci.roles], rows: p.raci.rows.map((r) => [r.task, ...r.cells]) });

  blocks.push({ kind: "h", text: "سابعا: المتابعة والتقويم (خطط، نفذ، تحقق، حسّن)" });
  blocks.push({ kind: "table", head: ["المستوى", "التوقيت", "من يراجع", "ماذا يُراجع", "المخرج"], rows: p.review, widths: [14, 14, 18, 32, 22] });
  blocks.push({ kind: "h2", text: "سجل المتابعة الشهري (يُعبأ في اجتماع اللجنة)" });
  blocks.push({ kind: "table", head: ["الشهر", "ما نُفذ", "قراءة المؤشر", "الانحراف عن المستهدف", "الإجراء التصحيحي", "الشاهد"], rows: p.months.slice(0, 10).map((x) => [x, "", "", "", "", ""]), widths: [16, 20, 14, 16, 20, 14] });

  blocks.push({ kind: "h", text: "ثامنا: المخاطر وخطط الاستجابة" });
  blocks.push({ kind: "table", head: ["الخطر المتوقع", "أثره", "الإجراء الوقائي", "البديل عند حدوثه"], rows: p.risks, widths: [25, 20, 30, 25] });

  if (p.team?.length) {
    blocks.push({ kind: "h", text: "تاسعا: فريق التنفيذ" });
    blocks.push({ kind: "table", head: ["الاسم", "الصفة", "الدور في الخطة"], rows: p.team, widths: [30, 30, 40] });
  }
  for (const a of p.annexes ?? []) {
    blocks.push({ kind: "pagebreak" });
    blocks.push({ kind: "h", text: a.title });
    if (a.intro) blocks.push({ kind: "note", text: a.intro });
    blocks.push({ kind: "table", head: a.head, rows: a.rows, widths: a.widths });
  }
  blocks.push({ kind: "signatures", roles: p.signatures });

  return {
    fileName: p.fileName, title: p.title, subtitle: `${p.schoolName} — العام الدراسي ${p.yearLabel}`,
    banner: p.banner, blocks, sources: p.sources, landscape: true, letterhead: p.letterhead,
  };
}
