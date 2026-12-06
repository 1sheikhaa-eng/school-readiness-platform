import Link from "next/link";
import { Badge, Card, Empty, input, PageHeader, SchoolPicker, type Tone } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { nodeLabel } from "@/lib/data/indicators";
import { DOC_STATUS_LABELS, EVIDENCE_CLASS_LABELS, WORKFLOW_LABELS } from "@/lib/labels";
import { normalizeText } from "@/lib/text/normalize";

const FILTERS: Record<string, string> = {
  all: "كل الوثائق",
  duplicates: "المكررة",
  ocr: "تحتاج تعرفا ضوئيا",
  inaccessible: "يتعذر الوصول",
  "awaiting-review": "شواهد بانتظار المراجعة",
  "awaiting-approval": "شواهد بانتظار الاعتماد",
  rereview: "شواهد تغيرت وثيقتها",
  returned: "شواهد معادة أو مرفوضة",
};

const docTone = (s: string): Tone => (s === "extracted" ? "good" : ["inaccessible", "extraction_failed", "deleted"].includes(s) ? "bad" : "warn");

export default async function EvidencePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const sp = await searchParams;
  const { db, schools } = await loadContext();
  const school = pickSchool(schools, sp.school);
  const filter = sp.filter ?? "all";
  const q = (sp.q ?? "").trim();
  const isLinkFilter = ["awaiting-review", "awaiting-approval", "rereview", "returned"].includes(filter);

  let docs: Record<string, unknown>[] = [];
  let links: Record<string, unknown>[] = [];
  if (isLinkFilter) {
    let lq = db
      .from("evidence_links")
      .select("id, status, classification, needs_rereview, created_at, review_note, document:documents(name), node:standard_nodes(official_code, official_text)")
      .order("created_at");
    if (school) lq = lq.eq("school_id", school.id);
    if (filter === "awaiting-review") lq = lq.in("status", ["draft", "in_review"]);
    if (filter === "awaiting-approval") lq = lq.eq("status", "reviewed");
    if (filter === "rereview") lq = lq.eq("needs_rereview", true);
    if (filter === "returned") lq = lq.in("status", ["returned", "rejected"]);
    links = (await lq.limit(300)).data ?? [];
  } else {
    let dq = db
      .from("documents")
      .select("id, name, folder_path, status, status_detail, duplicate_of, duplicate_kind, drive_modified_at, school_id, version:document_versions!documents_current_version_fk(page_count, language, extraction_confidence)")
      .order("drive_modified_at", { ascending: false });
    if (school) dq = dq.or(`school_id.eq.${school.id},school_id.is.null`);
    if (filter === "duplicates") dq = dq.not("duplicate_of", "is", null);
    if (filter === "ocr") dq = dq.eq("status", "needs_ocr");
    if (filter === "inaccessible") dq = dq.in("status", ["inaccessible", "deleted", "extraction_failed"]);
    if (q) {
      const nq = normalizeText(q).replace(/[%_]/g, "");
      const { data: hits } = await db.from("document_versions").select("document_id").ilike("search_text", `%${nq}%`).limit(300);
      const ids = [...new Set((hits ?? []).map((h) => h.document_id))];
      dq = ids.length ? dq.or(`id.in.(${ids.join(",")}),name.ilike.%${q.replace(/[%_,()]/g, "")}%`) : dq.ilike("name", `%${q.replace(/[%_,()]/g, "")}%`);
    }
    docs = (await dq.limit(300)).data ?? [];
  }

  return (
    <>
      <PageHeader title="الشواهد والوثائق" subtitle="الوثائق المقروءة من مجلدات Drive المعتمدة، وحالة الشواهد في مسار الإعداد والمراجعة والاعتماد." actions={<SchoolPicker schools={schools} current={school?.id} basePath="/evidence" extra={{ filter }} />} />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([k, l]) => (
          <Link key={k} href={{ pathname: "/evidence", query: { filter: k, school: school?.id ?? "" } }} className={`rounded-full border px-3 py-1 text-sm ${k === filter ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-white"}`}>{l}</Link>
        ))}
      </div>
      {!isLinkFilter && (
        <form className="mb-4 flex gap-2">
          <input type="hidden" name="filter" value={filter} />
          <input type="hidden" name="school" value={school?.id ?? ""} />
          <input name="q" defaultValue={q} placeholder="بحث في محتوى الوثائق وأسمائها" className={input} aria-label="بحث" />
        </form>
      )}
      <Card>
        {isLinkFilter ? (
          links.length ? (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-2 text-right">الوثيقة</th><th className="text-right">المؤشر</th><th className="text-right">التصنيف</th><th className="text-right">الحالة</th></tr></thead>
              <tbody className="divide-y divide-line">
                {links.map((l) => (
                  <tr key={l.id as string}>
                    <td className="py-2"><Link className="text-brand-700 underline" href={`/evidence/link/${l.id}`}>{(l.document as { name: string } | null)?.name}</Link></td>
                    <td className="text-xs">{l.node ? nodeLabel(l.node as { official_code: string | null; official_text: string }) : "—"}</td>
                    <td><Badge>{EVIDENCE_CLASS_LABELS[l.classification as string]}</Badge></td>
                    <td className="space-x-1 space-x-reverse"><Badge tone={l.status === "approved" ? "good" : "warn"}>{WORKFLOW_LABELS[l.status as string]}</Badge>{l.needs_rereview ? <Badge tone="bad">تغيرت الوثيقة</Badge> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>لا توجد شواهد في هذا التصنيف.</Empty>
        ) : docs.length ? (
          <table className="w-full text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2 text-right">الوثيقة</th><th className="text-right">الحالة</th><th className="text-right">الصفحات</th><th className="text-right">آخر تعديل</th></tr></thead>
            <tbody className="divide-y divide-line">
              {docs.map((d) => {
                const v = d.version as { page_count: number; extraction_confidence: number | null } | null;
                return (
                  <tr key={d.id as string}>
                    <td className="py-2">
                      <Link className="text-brand-700 underline" href={`/evidence/${d.id}`}>{d.name as string}</Link>
                      <div className="text-xs text-muted">{(d.folder_path as string) || "—"}{!d.school_id && " · مستوى المجمع"}</div>
                    </td>
                    <td className="space-y-1">
                      <Badge tone={docTone(d.status as string)}>{DOC_STATUS_LABELS[d.status as string]}</Badge>
                      {d.duplicate_of ? <Badge tone="warn">مكرر ({d.duplicate_kind === "near_text" ? "تشابه قوي" : "تطابق"})</Badge> : null}
                    </td>
                    <td className="num text-right">{v?.page_count ?? "—"}</td>
                    <td className="num text-right text-xs">{(d.drive_modified_at as string | null)?.slice(0, 10) ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <Empty>لا توجد وثائق مطابقة. أضيفي مجلدات الشواهد من صفحة ربط Google Drive.</Empty>}
      </Card>
    </>
  );
}
