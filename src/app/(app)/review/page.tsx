import { Notice, PageHeader, SchoolPicker } from "@/components/ui";
import { APPROVERS, hasAnyScope, requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { ReviewList, type ReviewGroup } from "./review-list";

export const maxDuration = 120;

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const { db, schools } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!school) return <Notice tone="warn">لا توجد مدرسة.</Notice>;
  const canApprove = hasAnyScope(me, APPROVERS);

  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db
      .from("evidence_links")
      .select("id, status, classification, why_selected, node_id, document:documents(id, name, folder_path, mime_type), version:document_versions(word_count), node:standard_nodes(official_code, official_text, sort_order)")
      .eq("school_id", school.id)
      .in("status", ["draft", "in_review", "reviewed"])
      .order("created_at")
      .range(from, from + 999);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const byNode = new Map<string, ReviewGroup & { order: string }>();
  for (const r of rows) {
    const node = r.node as { official_code: string | null; official_text: string } | null;
    const doc = r.document as { id: string; name: string; folder_path: string | null; mime_type: string } | null;
    if (!node || !doc) continue;
    const key = r.node_id as string;
    if (!byNode.has(key)) byNode.set(key, { nodeId: key, label: `${node.official_code ?? ""} — ${node.official_text}`, items: [], order: node.official_code ?? "" });
    byNode.get(key)!.items.push({
      id: r.id as string,
      docId: doc.id,
      name: doc.name,
      path: doc.folder_path ?? "",
      mime: doc.mime_type,
      why: (r.why_selected as string) ?? "",
      classification: r.classification as string,
      status: r.status as string,
      words: (r.version as { word_count: number } | null)?.word_count ?? 0,
    });
  }
  const groups = [...byNode.values()].sort((a, b) => a.order.localeCompare(b.order, undefined, { numeric: true }));

  return (
    <>
      <PageHeader
        title="مراجعة الشواهد واعتمادها"
        subtitle={`${rows.length} شاهدا بانتظار قرارك في ${school.name_ar}. افتحي أي ملف بالضغط عليه، ثم اعتمدي أو استبعدي (فرديا أو جماعيا).`}
        actions={<SchoolPicker schools={schools} current={school.id} basePath="/review" />}
      />
      {!canApprove && <div className="mb-4"><Notice tone="warn">الاعتماد مقصور على المديرة ومسؤولة التقويم.</Notice></div>}
      {groups.length ? <ReviewList groups={groups} /> : <Notice>لا توجد شواهد بانتظار القرار في هذه المدرسة.</Notice>}
    </>
  );
}
