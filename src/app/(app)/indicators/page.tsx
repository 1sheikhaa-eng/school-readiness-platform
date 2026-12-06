import Link from "next/link";
import { Badge, Card, Empty, Notice, PageHeader, pct, SchoolPicker, ScoreBar } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { scoreSchool } from "@/lib/data/indicators";
import { STATE_LABELS } from "@/lib/labels";

const FILTERS: Record<string, string> = {
  all: "الكل",
  "critical-unassessed": "حرجة غير مثبتة",
  "not-evaluated": "غير مقوّمة",
  "no-impact": "بلا إثبات أثر",
  unowned: "بلا مسؤول",
  "needs-review": "تحتاج مراجعة",
};

export default async function IndicatorsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const sp = await searchParams;
  const filter = sp.filter ?? "all";
  const { db, schools, cycle } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!cycle?.framework_id || !school)
    return <Notice tone="warn">يلزم إعداد مدرسة واحدة على الأقل ودورة تقويمية حالية مرتبطة بإصدار معايير معتمد (صفحة الهيكل والمستخدمون).</Notice>;
  const { groups, overall } = await scoreSchool(db, cycle.framework_id, school.id, cycle.id);
  const { data: owners } = await db.from("indicator_owners").select("node_id").eq("school_id", school.id);
  const owned = new Set((owners ?? []).map((o) => o.node_id));

  const keep = (i: (typeof groups)[number]["standards"][number]["indicators"][number]) => {
    switch (filter) {
      case "critical-unassessed":
        return i.isCritical && i.score.effectiveState !== "estimated";
      case "not-evaluated":
        return !["estimated", "proven_zero", "not_applicable"].includes(i.score.effectiveState);
      case "no-impact":
        return i.score.effectiveState === "estimated" && i.score.impact.applicable && i.score.impact.value === null;
      case "unowned":
        return !owned.has(i.nodeId);
      case "needs-review":
        return Boolean(i.assessment?.needs_review);
      default:
        return true;
    }
  };

  return (
    <>
      <PageHeader title="المؤشرات وبطاقات التحكيم" subtitle={`${school.name_ar} · ${cycle.name}. ${overall.explanation}`} actions={<SchoolPicker schools={schools} current={school.id} basePath="/indicators" extra={{ filter }} />} />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([k, l]) => (
          <Link key={k} href={{ pathname: "/indicators", query: { filter: k, school: school.id } }} className={`rounded-full border px-3 py-1 text-sm ${k === filter ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-white"}`}>{l}</Link>
        ))}
      </div>
      {groups.length === 0 && <Empty>لا توجد مؤشرات في الإصدار المعتمد للدورة.</Empty>}
      <div className="space-y-6">
        {groups.map((d) => (
          <Card key={d.node.id} title={`${d.node.official_code ?? ""} ${d.node.official_text}`} aside={<span className="num text-sm">{pct(d.agg.conservative)} <span className="text-xs text-muted">(قُوّم {d.agg.assessedRatio}%)</span></span>}>
            {d.agg.conditional && <div className="mb-3"><Notice tone="bad">مشروط: {d.agg.criticalConcerns.map((c) => `${c.label} — ${c.reason}`).join("؛ ")}</Notice></div>}
            {d.standards.map((s) => {
              const rows = s.indicators.filter(keep);
              if (!rows.length) return null;
              return (
                <div key={s.node.id} className="mb-4">
                  <div className="mb-2 flex items-center justify-between text-sm font-medium">
                    <span>{s.node.official_code ?? ""} {s.node.official_text}</span>
                    <span className="num text-xs text-muted">{pct(s.agg.conservative)}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-sm">
                      <tbody className="divide-y divide-line">
                        {rows.map((i) => (
                          <tr key={i.nodeId}>
                            <td className="w-1/2 py-2">
                              <Link href={`/indicators/${i.nodeId}?school=${school.id}`} className="text-brand-700 underline">{i.label}</Link>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {i.isCritical && <Badge tone="bad">حرج</Badge>}
                                {!owned.has(i.nodeId) && <Badge tone="warn">بلا مسؤول</Badge>}
                                {i.score.flags.includes("no_impact_evidence") && <Badge tone="warn">بلا إثبات أثر</Badge>}
                                {Boolean(i.assessment?.needs_review) && <Badge tone="bad">يحتاج مراجعة</Badge>}
                              </div>
                            </td>
                            <td className="text-xs"><Badge tone={i.score.effectiveState === "estimated" ? "info" : "neutral"}>{STATE_LABELS[i.score.effectiveState]}</Badge></td>
                            <td className="num w-14 text-right text-xs">{i.evidenceCount} شاهد</td>
                            <td className="w-40"><ScoreBar value={i.score.readiness.value} label="الجاهزية" /></td>
                            <td className="num w-14 text-right font-semibold">{pct(i.score.readiness.value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </Card>
        ))}
      </div>
    </>
  );
}
