import Link from "next/link";
import { Badge, btn, btnGhost, Card, Notice, PageHeader, SchoolPicker, Stat } from "@/components/ui";
import { REVIEWERS, hasAnyScope, requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { LEVELS, type IndicatorAnalysis, type Level } from "@/lib/action/analyze";
import { analyzeSchool } from "@/lib/action/load";
import { PLAN_SPECS } from "@/lib/action/plans";
import { FORM_TEMPLATES } from "@/lib/action/forms";
import { PARTIES } from "@/lib/followup/parties";
import { AssignBox } from "./assign-box";

export const maxDuration = 60;

const VERDICT = { strong: { l: "قوي", t: "good" }, weak: { l: "ضعيف", t: "warn" }, pending: { l: "لم يُعتمد", t: "neutral" }, rejected: { l: "مرفوض", t: "bad" } } as const;
const STATUS: Record<string, string> = { assigned: "أُسند ولم يُفتح", opened: "فُتح ولم يُرسل", submitted: "أُرسل وينتظر مراجعتك", returned: "أُعيد للتصحيح", accepted: "مقبول", cancelled: "ملغى" };
/** مؤشرات تحتاج عملا ميدانيا له نموذج خاص */
const SPECIAL: Record<string, string> = { "4-1-1-1": "evacuation_drill", "4-1-1-3": "evacuation_drill", "1-5-1-2": "evacuation_drill" };

export default async function ActionPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { db, schools, cycle } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!school || !cycle?.framework_id) return <Notice tone="warn">لا توجد مدرسة أو دورة حالية.</Notice>;
  const canAssign = hasAnyScope(user, REVIEWERS);

  const { analyses, committees, actions } = await analyzeSchool(db, school, cycle.framework_id, cycle.id);
  const byCode = new Map(analyses.map((a) => [a.code, a]));
  const count = (l: Level) => analyses.filter((a) => a.level === l).length;
  const rejected = analyses.reduce((n, a) => n + a.counts.rejected, 0);
  const pending = analyses.reduce((n, a) => n + a.counts.pending, 0);
  const staff = [...new Set(committees.flatMap((c) => c.members.map((m) => m.full_name)))].sort((a, b) => a.localeCompare(b, "ar"));
  const openItems = actions.items.filter((i) => !["accepted", "cancelled"].includes(i.status));
  const gen = (q: string) => `/api/generate?school=${school.id}&${q}`;
  const filter = sp.level as Level | undefined;

  return (
    <>
      <PageHeader
        title="محلل النواقص والإنجاز"
        subtitle="يفحص كل شاهد بصرامة، ويولد الخطط من بيانات مدرستنا، ويسند ما يحتاج عملا فعليا لمنسوبة محددة."
        actions={<>
          <SchoolPicker schools={schools} current={school.id} basePath="/action" />
          <Link href={`/action/tracking?school=${school.id}`} className={btn}>📋 متابعة النماذج المسندة ({openItems.length})</Link>
          <a href={gen("kind=index")} className={btnGhost}>⬇️ فهرس كل الشواهد (Word)</a>
        </>}
      />
      {actions.missingTable && <Notice tone="warn">الإسناد والنماذج تحتاج تحديث قاعدة البيانات 7. التحليل والتوليد يعملان الآن.</Notice>}
      <datalist id="staff-names">{staff.map((n) => <option key={n} value={n} />)}</datalist>

      <div className="mb-6 mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="ناقص" value={count("missing")} tone="bad" icon="✕" href={`/action?school=${school.id}&level=missing`} hint="لا شاهد مقبول" />
        <Stat label="ضعيف" value={count("weak")} tone="warn" icon="!" href={`/action?school=${school.id}&level=weak`} hint="شواهده كلها ضعيفة" />
        <Stat label="يحتاج دعما أقوى" value={count("needs_support")} tone="info" icon="↑" href={`/action?school=${school.id}&level=needs_support`} hint="مصدر واحد أو تغطية ناقصة" />
        <Stat label="مكتمل" value={count("solid")} tone="good" icon="✓" href={`/action?school=${school.id}&level=solid`} />
        <Stat label="شواهد مرفوضة" value={rejected} tone="bad" icon="⛔" hint="مكررة أو قديمة أو عامة منسوخة" />
        <Stat label="بانتظار اعتمادك" value={pending} tone="neutral" icon="⏳" href="/review" />
      </div>

      <Card title="🖨️ نماذج ورقية للطباعة" className="mb-6">
        <p className="mb-3 text-sm text-muted">لمن تفضل التعبئة باليد، أو إذا اعتمدتِ الملف الورقي شاهدا. كل نموذج بشعار المدرسة وديباجتها. سجّلي الملف الورقي في بطاقة المؤشر (قسم «الشواهد الورقية») ليظهر مكانه للمقيّم بعد اعتماده.</p>
        <div className="flex flex-wrap gap-2">
          {Object.values(FORM_TEMPLATES).map((t) => (
            <a key={t.key} href={`/api/generate?kind=blank&form=${t.key}&school=${school.id}`} className={btnGhost}>{t.title}</a>
          ))}
          <a href={`/api/generate?kind=paper_index&school=${school.id}`} className={btnGhost}>فهرس الملفات الورقية</a>
        </div>
      </Card>

      <Card title="📄 خطط تُنشأ تلقائيا من بيانات مدرستنا" className="mb-6">
        <p className="mb-4 text-sm leading-7 text-muted">الخطة لا تُنسخ من الوزارة: تبدأ من أرقام مدرستنا (نموذج بيانات قصير تعبئه المسؤولة)، ثم تختار المنصة البرامج التي يحتاجها هذا الواقع، وتحسب المستهدفات منه، وتوزعها على أشهر العام، وتسند كل برنامج لعضوة فعلية في اللجنة.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {Object.values(PLAN_SPECS).map((spec) => {
            const base = actions.items.filter((i) => i.template_key === spec.baselineForm && i.status !== "cancelled");
            const accepted = base.find((i) => i.status === "accepted");
            const related = spec.codes.map((c) => byCode.get(c)).filter(Boolean) as IndicatorAnalysis[];
            const weakPlans = related.flatMap((a) => a.weakPlans);
            const strong = related.some((a) => a.hasStrongPlan);
            const committee = committees.find((c) => spec.committee.test(c.name));
            return (
              <div key={spec.key} className="rounded-xl border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-brand-900">{spec.title}</h3>
                  {strong ? <Badge tone="good">توجد خطة قوية مربوطة</Badge> : <Badge tone="warn">لا توجد خطة مقبولة</Badge>}
                </div>
                <ul className="mt-3 space-y-1 text-sm">
                  <li>{accepted ? "✅" : base.length ? "⏳" : "⬜"} بيانات واقع المدرسة: {accepted ? `مقبولة (${accepted.assignee_name})` : base.length ? STATUS[base[0].status] : "لم تُطلب بعد"}</li>
                  <li>{committee ? "✅" : "⬜"} فريق التنفيذ: {committee ? `${committee.name} (${committee.members.length} عضوات)` : "لا توجد لجنة مطابقة في الملف الإداري"}</li>
                  {weakPlans.slice(0, 3).map((w) => <li key={w.id} className="text-rose-700">⚠️ «{w.docName}»: {w.reasons.join("؛ ")}</li>)}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={gen(`kind=plan&key=${spec.key}`)} className={accepted ? btn : btnGhost}>⬇️ {accepted ? "توليد الخطة (Word)" : "توليد مسودة الخطة"}</a>
                </div>
                {canAssign && !accepted && <div className="mt-3"><AssignBox schoolId={school.id} templateKey={spec.baselineForm} codes={spec.codes} /></div>}
              </div>
            );
          })}
        </div>
      </Card>

      {PARTIES.map((party) => {
        const list = party.codes.map((c) => byCode.get(c)).filter((a): a is IndicatorAnalysis & { nodeId: string } => !!a && (!filter || a.level === filter))
          .sort((a, b) => LEVELS[a.level].order - LEVELS[b.level].order);
        if (!list.length) return null;
        const open = list.filter((a) => a.level !== "solid").length;
        return (
          <Card key={party.key} className="mb-5" title={<span>{party.icon} {party.name} <span className="text-sm font-normal text-muted">({open} من {list.length} يحتاج عملا)</span></span>}
            aside={<a href={gen(`kind=index&party=${party.key}`)} className="text-sm text-brand-700 underline">⬇️ فهرس شواهد الجهة</a>}>
            <div className="space-y-2">
              {list.map((a) => {
                const items = actions.items.filter((i) => i.node_codes.includes(a.code) && i.status !== "cancelled");
                const bad = a.checks.filter((c) => c.verdict !== "strong");
                return (
                  <details key={a.code} className="rounded-xl border border-line p-3" open={a.level === "missing" && a.isCritical}>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                      <span className="num font-semibold text-brand-900">{a.code}</span>
                      <Badge tone={LEVELS[a.level].tone}>{LEVELS[a.level].label}</Badge>
                      {a.isCritical && <Badge tone="bad">حرج</Badge>}
                      <span className="min-w-0 flex-1 truncate text-ink">{a.text}</span>
                      <span className="text-xs text-muted">قوي {a.counts.strong} · ضعيف {a.counts.weak} · مرفوض {a.counts.rejected} · تغطية {Math.round(a.coverage * 100)}%</span>
                    </summary>
                    <div className="mt-3 space-y-3 text-sm">
                      {a.reasons.length > 0 && <p className="text-muted">السبب: {a.reasons.join("؛ ")}</p>}
                      {bad.length > 0 && (
                        <div>
                          <p className="mb-1 font-medium">شواهد لا تُحتسب كاملة:</p>
                          <ul className="space-y-1">
                            {bad.map((c) => (
                              <li key={c.id} className="flex flex-wrap items-center gap-2">
                                <Badge tone={VERDICT[c.verdict].t}>{VERDICT[c.verdict].l}</Badge>
                                <Link href={`/evidence/${c.documentId}`} className="underline">{c.docName}</Link>
                                <span className="text-muted">{c.reasons.join("؛ ")}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {a.uncovered.length > 0 && (
                        <div>
                          <p className="mb-1 font-medium">ممارسات مطلوبة بلا شاهد مقبول ({a.uncovered.length}):</p>
                          <ul className="list-inside list-disc space-y-1 text-muted">{a.uncovered.map((p) => <li key={p}>{p}</li>)}</ul>
                        </div>
                      )}
                      {items.length > 0 && (
                        <p className="text-muted">نماذج مسندة: {items.map((i) => `${i.assignee_name} (${STATUS[i.status]})`).join("، ")}</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/indicators/${a.nodeId}?school=${school.id}`} className={btnGhost}>بطاقة المؤشر</Link>
                        {Object.values(PLAN_SPECS).filter((s) => s.codes.includes(a.code)).map((s) => (
                          <a key={s.key} href={gen(`kind=plan&key=${s.key}`)} className={btnGhost}>⬇️ {s.title}</a>
                        ))}
                      </div>
                      {canAssign && a.level !== "solid" && (
                        <div className="space-y-2">
                          <AssignBox schoolId={school.id} templateKey="practice_report" codes={[a.code]} title={`توثيق تنفيذ: المؤشر ${a.code}`}
                            guidanceOptions={a.uncovered.length ? a.uncovered : [a.text]} label="إسناد تنفيذ ممارسة وتوثيقها" />
                          {SPECIAL[a.code] && <AssignBox schoolId={school.id} templateKey={SPECIAL[a.code]} codes={[a.code]} />}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          </Card>
        );
      })}
    </>
  );
}
