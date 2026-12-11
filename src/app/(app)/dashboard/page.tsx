import Link from "next/link";
import { Badge, Card, Empty, Notice, PageHeader, pct, scoreTone, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext } from "@/lib/data/context";
import { fetchAll } from "@/lib/data/fetch-all";
import { nodeLabel, scoreSchool } from "@/lib/data/indicators";
import { computePriorities } from "@/lib/priorities/engine";
import { aggregateComplex } from "@/lib/scoring/aggregate";

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
type N = { official_code: string | null; official_text: string; is_critical: boolean };
const asNode = (x: unknown) => x as N;
const ownerName = (x: unknown) => (x as { full_name: string } | null)?.full_name ?? null;
const HEAT: Record<string, string> = { good: "bg-emerald-100 text-emerald-900", warn: "bg-amber-100 text-amber-900", bad: "bg-rose-100 text-rose-900", neutral: "bg-slate-100 text-slate-500" };

export default async function Dashboard() {
  await requireUser();
  const { db, schools, cycle } = await loadContext();
  if (!cycle?.framework_id || !schools.length) {
    return (
      <>
        <PageHeader title="مركز قيادة التقويم والجودة" />
        <Notice tone="warn">
          لا توجد بيانات بعد. خطوات البدء: 1) إضافة المدارس والدورة الحالية من <Link className="underline" href="/settings">الهيكل والمستخدمون</Link>؛
          2) استيراد المعايير من <Link className="underline" href="/standards">مكتبة المعايير</Link> واعتمادها وربطها بالدورة؛ 3) ربط مجلدات الشواهد من <Link className="underline" href="/drive">Google Drive</Link>.
        </Notice>
      </>
    );
  }
  const today = new Date().toISOString().slice(0, 10);
  const perSchool = await Promise.all(schools.map(async (s) => ({ school: s, ...(await scoreSchool(db, cycle.framework_id!, s.id, cycle.id)) })));
  const complex = aggregateComplex(perSchool.map((p) => ({ schoolId: p.school.id, schoolName: p.school.name_ar, agg: p.overall })), perSchool[0]?.cfg);
  const allScored = perSchool.flatMap((p) => p.scored.map((x) => ({ ...x, schoolName: p.school.name_ar })));
  const applicable = allScored.filter((x) => x.score.effectiveState !== "not_applicable");
  const assessed = applicable.filter((x) => ["estimated", "proven_zero"].includes(x.score.effectiveState));

  const approvedLinks = await fetchAll<{ node_id: string; school_id: string }>(
    () => db.from("evidence_links").select("id", { count: "exact", head: true }).eq("status", "approved"),
    (a, b) => db.from("evidence_links").select("node_id, school_id").eq("status", "approved").order("id").range(a, b),
  );
  const proven = new Set(approvedLinks.map((l) => `${l.node_id}:${l.school_id}`));
  const [docs, ev, gapsRes, tasksRes, ownersRes, alertsRes] = await Promise.all([
    Promise.all([
      db.from("documents").select("id", { count: "exact", head: true }).eq("status", "extracted"),
      db.from("documents").select("id", { count: "exact", head: true }).not("duplicate_of", "is", null),
      db.from("documents").select("id", { count: "exact", head: true }).eq("status", "inaccessible"),
    ]),
    db.from("evidence_links").select("id, status, needs_rereview, created_at, updated_at, classification, document:documents(name), node:standard_nodes(official_code, official_text)"),
    db.from("gaps").select("id, title, severity, urgency, impact, due_date, status, school_id, owner:profiles!gaps_owner_id_fkey(full_name), node:standard_nodes(official_code, official_text, is_critical)").in("status", ["open", "in_progress"]),
    db.from("tasks").select("id, title, due_date, status, owner:profiles!tasks_owner_id_fkey(full_name)").not("status", "in", "(done,cancelled)"),
    db.from("indicator_owners").select("node_id, school_id"),
    db.from("alerts").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(8),
  ]);
  const [docExtracted, docDup, docInacc] = docs.map((r) => r.count ?? 0);
  const E = ev.data ?? [];
  const G = gapsRes.data ?? [];
  const T = tasksRes.data ?? [];
  const owned = new Set((ownersRes.data ?? []).map((o) => `${o.node_id}:${o.school_id}`));
  const overdue = T.filter((t) => t.due_date && t.due_date < today);
  const dueWeek = T.filter((t) => t.due_date && t.due_date >= today && Date.parse(t.due_date) - Date.parse(today) <= 7 * 864e5);
  const critGaps = G.filter((g) => g.severity >= 4 || asNode(g.node).is_critical);
  const awaitingReview = E.filter((e) => ["draft", "in_review"].includes(e.status));
  const awaitingApproval = E.filter((e) => e.status === "reviewed");
  const rereview = E.filter((e) => e.needs_rereview);
  const noImpact = assessed.filter((x) => x.score.impact.applicable && x.score.impact.value === null);
  const schoolName = (id: string) => schools.find((s) => s.id === id)?.name_ar ?? "";

  const priorities = computePriorities({
    today,
    visitDate: cycle.visit_date,
    gaps: G.map((g) => ({
      id: g.id, title: g.title, severity: g.severity, urgency: g.urgency, impact: g.impact,
      isCriticalIndicator: asNode(g.node).is_critical, dueDate: g.due_date, status: g.status,
      ownerName: ownerName(g.owner), schoolName: schoolName(g.school_id),
      indicatorLabel: nodeLabel(asNode(g.node)),
    })),
    tasks: T.map((t) => ({ id: t.id, title: t.title, dueDate: t.due_date, status: t.status, ownerName: ownerName(t.owner) })),
    evidenceAwaitingReview: awaitingReview.map((e) => ({ id: e.id, createdAt: e.created_at })),
    evidenceAwaitingApproval: awaitingApproval.map((e) => ({ id: e.id, createdAt: e.updated_at })),
    evidenceNeedsRereview: rereview.map((e) => ({ id: e.id, documentName: (e.document as unknown as { name: string }).name, indicatorLabel: nodeLabel(asNode(e.node)) })),
    criticalIndicatorsNotAssessed: applicable.filter((x) => x.isCritical && x.score.effectiveState !== "estimated").map((x) => ({ nodeId: x.nodeId, label: x.label, schoolName: x.schoolName })),
    indicatorsWithoutOwner: perSchool.reduce((a, p) => a + p.scored.filter((x) => !owned.has(`${x.nodeId}:${p.school.id}`)).length, 0),
    inaccessibleDocuments: docInacc,
    impactMissingIndicators: noImpact.length,
    assessedRatio: applicable.length ? Math.round((assessed.length / applicable.length) * 1000) / 10 : null,
  });
  const coverage = applicable.length ? Math.round((perSchool.reduce((a, p) => a + p.scored.filter((x) => x.score.effectiveState !== "not_applicable" && proven.has(`${x.nodeId}:${p.school.id}`)).length, 0) / applicable.length) * 100) : null;
  const noneAssessed = assessed.length === 0;
  const daysToVisit = cycle.visit_date ? Math.round((Date.parse(cycle.visit_date) - Date.parse(today)) / 864e5) : null;
  const domains = perSchool[0]?.groups.map((g) => g.node) ?? [];

  return (
    <>
      <section className="mb-6 overflow-hidden rounded-3xl border border-brand-100 bg-gradient-to-l from-brand-50 via-white to-accent-50 p-6 text-ink shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-sm text-brand-600">{cycle.name}</p>
            <h1 className="mt-1 text-2xl font-bold text-brand-900 lg:text-3xl">مركز قيادة التقويم والجودة</h1>
            <p className="mt-2 text-sm text-muted">{schools.map((s) => s.name_ar).join(" · ")}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <Link href="/followup" className="rounded-full bg-brand-600 px-4 py-1.5 font-medium text-white hover:bg-brand-700">📣 النواقص حسب الجهة</Link>
              <Link href="/review" className="rounded-full border border-brand-100 bg-white px-4 py-1.5 text-brand-700 hover:bg-brand-50">✅ مراجعة الشواهد ({awaitingReview.length + awaitingApproval.length})</Link>
              <a href="https://www.vision2030.gov.sa/ar/" target="_blank" rel="noopener noreferrer" className="rounded-full border border-brand-100 bg-white px-4 py-1.5 text-brand-700 hover:bg-brand-50">🇸🇦 رؤية 2030</a>
            </div>
          </div>
          <div className="flex gap-4">
            <Ring value={coverage} label="تغطية الشواهد" />
            <Ring value={noneAssessed ? null : complex.mean} label={noneAssessed ? "لم تُقوَّم بعد" : "الجاهزية"} />
            {daysToVisit !== null && daysToVisit >= 0 && (
              <div className="grid h-28 w-28 place-items-center rounded-full bg-accent-50 text-center ring-4 ring-accent-100">
                <div><div className="num text-3xl font-bold text-accent-600">{daysToVisit}</div><div className="text-xs text-muted">يوما للزيارة</div></div>
              </div>
            )}
          </div>
        </div>
      </section>
      {noneAssessed ? (
        <div className="mb-4"><Notice tone="info">الجاهزية تُحسب من حكم الفريق على كل مؤشر (مستوى الممارسة والأثر)، ولم يُقوَّم أي مؤشر بعد، لذلك لا تظهر نسبة. ابدئي من <Link className="underline" href="/indicators">المؤشرات وبطاقات التحكيم</Link>: افتحي المؤشر الذي اعتُمدت شواهده وأدخلي الحكم. تغطية الشواهد تظهر بجانبها.</Notice></div>
      ) : complex.conditional && <div className="mb-4"><Notice tone="bad">{complex.explanation}{perSchool.some((p) => p.overall.conditional) && ". توجد مؤشرات حرجة غير مثبتة؛ الجاهزية مشروطة بمعالجتها."}</Notice></div>}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat icon="🎯" label="الجاهزية الداخلية (محافظ)" value={pct(complex.mean)} hint={`قُوّم ${assessed.length} من ${applicable.length} مؤشر-مدرسة`} tone={scoreTone(complex.mean)} />
        <Stat icon="🧱" tone="info" label="اكتمال الشواهد" value={pct(avg(applicable.map((x) => x.score.completeness.value)))} hint="متوسط المؤشرات المحسوبة" />
        <Stat icon="💎" tone="good" label="جودة الشواهد" value={pct(avg(applicable.map((x) => x.score.quality.value)))} />
        <Stat icon="📈" label="مؤشرات مقوّمة بلا إثبات أثر" value={noImpact.length} tone={noImpact.length ? "warn" : "neutral"} href="/indicators?filter=no-impact" />
        <Stat icon="📄" tone="info" label="وثائق محللة" value={docExtracted} hint={`${docDup} مكررة · ${docInacc} يتعذر الوصول`} href="/evidence" />
        <Stat icon="🧩" label="فجوات حرجة مفتوحة" value={critGaps.length} tone={critGaps.length ? "bad" : "neutral"} href="/gaps" />
        <Stat icon="⏰" label="مهام متأخرة" value={overdue.length} tone={overdue.length ? "bad" : "neutral"} href="/tasks?filter=overdue" />
        <Stat icon="📅" tone="info" label="مستحقة هذا الأسبوع" value={dueWeek.length} href="/tasks" />
        <Stat icon="🔍" tone="warn" label="بانتظار المراجعة" value={awaitingReview.length} href="/evidence?filter=awaiting-review" />
        <Stat icon="✍️" tone="warn" label="بانتظار الاعتماد" value={awaitingApproval.length} href="/evidence?filter=awaiting-approval" />
        <Stat icon="🔄" label="شواهد تغيرت وثيقتها" value={rereview.length} tone={rereview.length ? "warn" : "neutral"} href="/evidence?filter=rereview" />
        <Stat icon="🏫" label="أدنى مدرسة" value={pct(complex.min)} hint={`المدى ${complex.spread ?? "—"} نقطة`} tone={scoreTone(complex.min)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card title="ما الذي يحتاج تدخلي الآن؟">
          {priorities.length ? (
            <ol className="space-y-3">
              {priorities.map((p, i) => (
                <li key={p.key} className={`rounded-lg border-r-4 bg-surface p-3 ${p.severity === "critical" ? "border-rose-500" : p.severity === "high" ? "border-amber-500" : "border-brand-600"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <Link href={p.href} className="font-semibold text-brand-900 underline-offset-2 hover:underline">{i + 1}. {p.title}</Link>
                    <Badge tone={p.severity === "critical" ? "bad" : p.severity === "high" ? "warn" : "info"}>{{ critical: "حرج", high: "مرتفع", medium: "متوسط" }[p.severity]}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted">{p.why}</p>
                  <p className="mt-1 text-sm"><b>الإجراء:</b> {p.action}</p>
                </li>
              ))}
            </ol>
          ) : <Empty>لا توجد أولويات عاجلة بحسب البيانات الحالية. تأكدي أن المؤشرات مقوّمة والشواهد مربوطة، فغياب البيانات لا يعني غياب المشكلات.</Empty>}
        </Card>

        <div className="space-y-6">
          <Card title="الجاهزية بحسب المجالات والمدارس">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className="py-1 text-right text-xs text-muted">المجال</th>{perSchool.map((p) => <th key={p.school.id} className="px-1 text-center text-xs text-muted">{p.school.name_ar}</th>)}</tr></thead>
                <tbody>
                  {domains.map((d) => (
                    <tr key={d.id}>
                      <td className="py-1 text-xs">{d.official_code ?? ""} {d.official_text.slice(0, 40)}</td>
                      {perSchool.map((p) => {
                        const g = p.groups.find((x) => x.node.id === d.id);
                        const v = g?.agg.conservative ?? null;
                        return (
                          <td key={p.school.id} className="p-1">
                            <Link href={`/indicators?school=${p.school.id}`} className={`num block rounded px-2 py-1 text-center text-xs font-semibold ${HEAT[scoreTone(v)]}`} title={g?.agg.explanation}>
                              {pct(v)}{g?.agg.conditional ? " !" : ""}
                            </Link>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr className="border-t border-line">
                    <td className="py-1 text-xs font-semibold">الإجمالي</td>
                    {perSchool.map((p) => <td key={p.school.id} className="num p-1 text-center text-xs font-bold">{pct(p.overall.conservative)}<div className="font-normal text-muted">قُوّم {p.overall.assessedRatio}%</div></td>)}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">المتوسط المحافظ يحتسب المؤشرات غير المقوّمة صفرا. علامة ! تعني وجود مؤشر حرج غير مثبت.</p>
          </Card>
          <Card title="تنبيهات تعديل الوثائق والوصول">
            {alertsRes.data?.length ? (
              <ul className="space-y-2 text-sm">
                {alertsRes.data.map((a) => <li key={a.id}><div>{a.message}</div><div className="text-xs text-muted">الإجراء: {a.action_required}</div></li>)}
              </ul>
            ) : <p className="text-sm text-muted">لا توجد تنبيهات مفتوحة.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}

function Ring({ value, label }: { value: number | null; label: string }) {
  const v = value ?? 0;
  const shown = value === null ? "—" : pct(value);
  return (
    <div className="grid h-28 w-28 place-items-center rounded-full" style={{ background: `conic-gradient(#2aa19c ${v * 3.6}deg, #d7ecea 0)` }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
      <div className="grid h-[5.5rem] w-[5.5rem] place-items-center rounded-full bg-white text-center">
        <div><div className="num text-2xl font-bold text-brand-900">{shown}</div><div className="text-xs text-muted">{label}</div></div>
      </div>
    </div>
  );
}
