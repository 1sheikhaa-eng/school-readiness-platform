import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { hasRole, MANAGERS, requireUser } from "@/lib/auth";
import { DIMENSION_LABELS, PROVENANCE_LABELS } from "@/lib/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { toggleCritical } from "../actions";

export default async function FrameworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const db = await supabaseServer();
  const [{ data: fw }, { data: nodes }, { data: reqs }] = await Promise.all([
    db.from("standards_frameworks").select("*").eq("id", id).maybeSingle(),
    db.from("standard_nodes").select("*").eq("framework_id", id).order("sort_order"),
    db.from("indicator_requirements").select("*, node:standard_nodes!inner(framework_id)").eq("node.framework_id", id).order("sort_order"),
  ]);
  if (!fw) notFound();
  const canEdit = hasRole(me, MANAGERS);
  const kids = (pid: string) => (nodes ?? []).filter((n) => n.parent_id === pid);
  const indicators = (nodes ?? []).filter((n) => n.level === "indicator");
  const noCode = indicators.filter((n) => n.provenance === "official" && !n.official_code).length;
  const noReq = indicators.filter((n) => !(reqs ?? []).some((r) => r.node_id === n.id)).length;

  const Node = ({ n }: { n: NonNullable<typeof nodes>[number] }) => (
    <div className="flex flex-wrap items-start gap-2">
      {n.official_code ? <span className="num rounded bg-brand-50 px-1.5 py-0.5 text-xs font-semibold text-brand-700">{n.official_code}</span> : n.provenance === "official" ? <Badge tone="warn">بلا رمز: يلزم التحقق</Badge> : null}
      <span className="flex-1">{n.official_text}</span>
      <span className="text-xs text-muted">ص {n.source_page ?? "—"}</span>
      {n.provenance !== "official" && <Badge tone="warn">{PROVENANCE_LABELS[n.provenance]}</Badge>}
      {n.official_weight !== null && <Badge tone="info">وزن رسمي {n.official_weight} ({n.official_weight_source})</Badge>}
      {n.is_critical && <Badge tone="bad">حرج</Badge>}
    </div>
  );

  return (
    <>
      <PageHeader title={fw.title} subtitle={`${fw.issuer} · الإصدار ${fw.version_label} · المصدر: ${fw.source_title}`} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone="info">{indicators.length} مؤشرا</Badge>
        {noCode > 0 && <Badge tone="warn">{noCode} مؤشرا رسميا بلا رمز</Badge>}
        {noReq > 0 && <Badge tone="warn">{noReq} مؤشرا بلا متطلبات إثبات</Badge>}
      </div>
      {noReq > 0 && <div className="mb-4"><Notice tone="warn">المؤشرات بلا متطلبات إثبات لا تُحسب لها درجة اكتمال. أضيفي المتطلبات من بطاقة المؤشر.</Notice></div>}
      <div className="space-y-4">
        {kids.length === 0 && null}
        {(nodes ?? []).filter((n) => n.level === "domain").map((d) => (
          <Card key={d.id} title={<Node n={d} />}>
            <div className="space-y-4">
              {kids(d.id).map((s) => (
                <div key={s.id} className="rounded-lg border border-line p-3">
                  <div className="mb-2 font-medium"><Node n={s} /></div>
                  <ul className="space-y-2 border-r-2 border-brand-100 pr-3 text-sm">
                    {kids(s.id).map((i) => (
                      <li key={i.id}>
                        <Node n={i} />
                        {i.verification_note && <p className="mt-1 text-xs text-amber-800">! {i.verification_note}</p>}
                        <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
                          <span>متطلبات الإثبات: {(reqs ?? []).filter((r) => r.node_id === i.id).map((r) => `${r.description} (${DIMENSION_LABELS[r.dimension]})`).join("؛ ") || "—"}</span>
                          <Link className="text-brand-700 underline" href={`/indicators/${i.id}`}>بطاقة التحكيم</Link>
                          {canEdit && (
                            <form action={toggleCritical} className="inline">
                              <input type="hidden" name="id" value={i.id} /><input type="hidden" name="fw" value={id} />
                              <input type="hidden" name="value" value={i.is_critical ? "0" : "1"} />
                              <button className="underline">{i.is_critical ? "إلغاء وسم حرج" : "وسم كمؤشر حرج"}</button>
                            </form>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
