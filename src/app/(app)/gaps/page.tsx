import Link from "next/link";
import { Badge, Card, Empty, PageHeader, SchoolPicker } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { nodeLabel } from "@/lib/data/indicators";
import { GAP_STATUS_LABELS, GAP_TYPE_LABELS } from "@/lib/labels";

export default async function GapsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const sp = await searchParams;
  const { db, schools } = await loadContext();
  const school = pickSchool(schools, sp.school);
  const showClosed = sp.closed === "1";
  let q = db.from("gaps").select("*, node:standard_nodes(official_code, official_text, is_critical), owner:profiles!gaps_owner_id_fkey(full_name)");
  if (school) q = q.eq("school_id", school.id);
  if (!showClosed) q = q.in("status", ["open", "in_progress", "resolved_pending_verification"]);
  const { data: gaps } = await q;
  const today = new Date().toISOString().slice(0, 10);
  const ranked = (gaps ?? [])
    .map((g) => ({ ...g, rank: g.severity * g.urgency * g.impact * ((g.node as { is_critical: boolean }).is_critical ? 1.6 : 1) * (g.due_date && g.due_date < today ? 1.3 : 1) }))
    .sort((a, b) => b.rank - a.rank);
  return (
    <>
      <PageHeader title="الفجوات" subtitle="مرتبة بحسب الخطورة والإلحاح والأثر، مع مضاعفة المؤشرات الحرجة والمتأخرة." actions={<SchoolPicker schools={schools} current={school?.id} basePath="/gaps" />} />
      <div className="mb-4"><Link className="text-sm text-brand-700 underline" href={{ pathname: "/gaps", query: { school: school?.id ?? "", closed: showClosed ? "0" : "1" } }}>{showClosed ? "إخفاء المغلقة" : "عرض المغلقة أيضا"}</Link></div>
      <Card>
        {ranked.length ? (
          <table className="w-full text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2 text-right">الفجوة</th><th className="text-right">النوع</th><th className="text-right">المسؤول والموعد</th><th className="text-right">الحالة</th></tr></thead>
            <tbody className="divide-y divide-line">
              {ranked.map((g) => (
                <tr key={g.id}>
                  <td className="py-2"><Link href={`/gaps/${g.id}`} className="text-brand-700 underline">{g.title}</Link><div className="text-xs text-muted">{nodeLabel(g.node as { official_code: string | null; official_text: string })}</div></td>
                  <td><Badge>{GAP_TYPE_LABELS[g.gap_type]}</Badge> {(g.node as { is_critical: boolean }).is_critical && <Badge tone="bad">حرج</Badge>}</td>
                  <td className="text-xs">{(g.owner as { full_name: string } | null)?.full_name ?? <Badge tone="warn">بلا مسؤول</Badge>}<div className={`num ${g.due_date && g.due_date < today ? "text-rose-700" : ""}`}>{g.due_date ?? "بلا موعد"}</div></td>
                  <td><Badge tone={g.status === "verified_closed" ? "good" : "warn"}>{GAP_STATUS_LABELS[g.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>لا توجد فجوات مسجلة. تُسجل الفجوات من بطاقة التحكيم لكل مؤشر.</Empty>}
      </Card>
    </>
  );
}
