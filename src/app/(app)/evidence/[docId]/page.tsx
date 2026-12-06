import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, input, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext } from "@/lib/data/context";
import { nodeLabel } from "@/lib/data/indicators";
import { DIMENSION_LABELS, DOC_STATUS_LABELS, EVIDENCE_CLASS_LABELS, WORKFLOW_LABELS } from "@/lib/labels";
import { relevanceHint } from "@/lib/text/normalize";
import { linkEvidence } from "../actions";

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ docId: string }>; searchParams: Promise<{ node?: string }> }) {
  const { docId } = await params;
  const { node: chosenNode } = await searchParams;
  await requireUser();
  const { db, schools, cycle } = await loadContext();
  const { data: doc } = await db
    .from("documents")
    .select("*, version:document_versions!documents_current_version_fk(*), dup:documents!duplicate_of(id, name)")
    .eq("id", docId)
    .maybeSingle();
  if (!doc) notFound();
  const v = doc.version as { id: string; page_texts: string[]; page_count: number; language: string; extraction_confidence: number; extraction_method: string; created_at: string } | null;
  const { data: versions } = await db.from("document_versions").select("id, created_at, drive_modified_at").eq("document_id", docId).order("created_at", { ascending: false });
  const { data: links } = await db.from("evidence_links").select("id, status, classification, school_id, needs_rereview, version_id, node:standard_nodes(official_code, official_text)").eq("document_id", docId);

  // اقتراح مؤشرات بالصلة النصية (اقتراح فقط، والحكم للمراجع البشري)
  let suggestions: { id: string; label: string; score: number; matched: string[] }[] = [];
  const { data: indicators } = cycle?.framework_id
    ? await db.from("standard_nodes").select("id, official_code, official_text").eq("framework_id", cycle.framework_id).eq("level", "indicator")
    : { data: [] as { id: string; official_code: string | null; official_text: string }[] };
  if (v?.page_texts?.length && indicators?.length) {
    const text = v.page_texts.join("\n");
    suggestions = indicators
      .map((n) => ({ id: n.id, label: nodeLabel(n), ...relevanceHint(n.official_text, text) }))
      .filter((s) => s.score >= 40)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }
  const chosen = indicators?.find((n) => n.id === chosenNode);
  const { data: reqs } = chosen ? await db.from("indicator_requirements").select("*").eq("node_id", chosen.id).order("sort_order") : { data: [] };
  const linkSchools = doc.school_id ? schools.filter((s) => s.id === doc.school_id) : schools;

  return (
    <>
      <PageHeader
        title={doc.name}
        subtitle={<>{doc.folder_path || "—"} · {doc.web_view_link && <a className="text-brand-700 underline" href={doc.web_view_link} target="_blank" rel="noreferrer">فتح في Drive</a>}</>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone={doc.status === "extracted" ? "good" : "warn"}>{DOC_STATUS_LABELS[doc.status]}</Badge>
        {doc.status_detail && <Badge tone="warn">{doc.status_detail}</Badge>}
        {v && <Badge>ثقة الاستخراج {Math.round(v.extraction_confidence * 100)}%</Badge>}
        {v && <Badge>اللغة: {v.language}</Badge>}
        {(versions?.length ?? 0) > 1 && <Badge tone="info">{versions!.length} نسخ محفوظة</Badge>}
      </div>
      {doc.dup && (
        <div className="mb-4">
          <Notice tone="warn">هذه الوثيقة نسخة من <Link className="underline" href={`/evidence/${(doc.dup as { id: string }).id}`}>{(doc.dup as { name: string }).name}</Link>. لا تضاعف قيمة الشاهد؛ اربطي الأصل بدلا منها.</Notice>
        </div>
      )}
      {doc.status === "inaccessible" && <div className="mb-4"><Notice tone="bad">الوثيقة غير قابلة للتحقق حاليا؛ لا تُعد مفقودة ولا مكتملة.</Notice></div>}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card title="المحتوى المستخرج">
          {v?.page_texts?.length ? (
            <div className="max-h-[70vh] space-y-3 overflow-y-auto">
              {v.page_texts.map((t, i) => (
                <details key={i} open={i < 2} className="rounded-lg border border-line">
                  <summary className="cursor-pointer bg-surface px-3 py-1.5 text-xs font-medium">صفحة / مقطع {i + 1}</summary>
                  <pre className="whitespace-pre-wrap p-3 font-sans text-sm leading-7">{t || "— لا نص —"}</pre>
                </details>
              ))}
            </div>
          ) : <Notice tone="warn">لم يُستخرج نص من هذه الوثيقة. لا يُحكم على محتواها من اسمها.</Notice>}
        </Card>

        <div className="space-y-6">
          <Card title="ارتباطات الوثيقة بالمؤشرات">
            {links?.length ? (
              <ul className="space-y-2 text-sm">
                {links.map((l) => (
                  <li key={l.id}>
                    <Link className="text-brand-700 underline" href={`/evidence/link/${l.id}`}>{nodeLabel(l.node as unknown as { official_code: string | null; official_text: string })}</Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge>{EVIDENCE_CLASS_LABELS[l.classification]}</Badge>
                      <Badge tone={l.status === "approved" ? "good" : "warn"}>{WORKFLOW_LABELS[l.status]}</Badge>
                      <Badge>{schools.find((s) => s.id === l.school_id)?.name_ar}</Badge>
                      {l.version_id !== v?.id && <Badge tone="bad">مبني على نسخة سابقة</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">غير مرتبطة بأي مؤشر.</p>}
          </Card>

          {v && (
            <Card title="ربط بمؤشر">
              {!cycle?.framework_id ? (
                <Notice tone="warn">حددي إصدار المعايير للدورة الحالية من صفحة الهيكل أولا.</Notice>
              ) : !chosen ? (
                <>
                  <p className="mb-2 text-xs text-muted">مؤشرات مقترحة بحسب تطابق المصطلحات (اقتراح آلي لا يثبت الصلة):</p>
                  <ul className="mb-4 space-y-1 text-sm">
                    {suggestions.length ? suggestions.map((s) => (
                      <li key={s.id}><Link className="text-brand-700 underline" href={`?node=${s.id}`}>{s.label}</Link> <span className="num text-xs text-muted">{s.score}%</span></li>
                    )) : <li className="text-muted">لا اقتراحات</li>}
                  </ul>
                  <form className="flex gap-2">
                    <select name="node" className={input} aria-label="اختيار مؤشر">{indicators?.map((n) => <option key={n.id} value={n.id}>{nodeLabel(n)}</option>)}</select>
                    <button className="rounded-lg border border-line px-3 text-sm">اختيار</button>
                  </form>
                </>
              ) : (
                <ActionForm action={linkEvidence} submit="إنشاء الشاهد (مسودة)" className="space-y-3">
                  <p className="text-sm font-medium">{nodeLabel(chosen)}</p>
                  <input type="hidden" name="document_id" value={doc.id} />
                  <input type="hidden" name="version_id" value={v.id} />
                  <input type="hidden" name="node_id" value={chosen.id} />
                  <Field label="المدرسة" hint={doc.school_id ? undefined : "وثيقة على مستوى المجمع: اختاري مدرسة واحدة؛ لا يُعمم الشاهد على بقية المدارس دون إثبات"}>
                    <select name="school_id" required className={input}>{linkSchools.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}</select>
                  </Field>
                  <Field label="الصفحات التي تدعم الارتباط" hint="مثال: 3, 5-7"><input name="pages" required className={input} dir="ltr" /></Field>
                  <Field label="المقتطف الداعم"><textarea name="excerpt" rows={3} className={input} /></Field>
                  <fieldset>
                    <legend className="mb-1 text-xs text-muted">متطلبات الإثبات التي يغطيها</legend>
                    {reqs?.length ? reqs.map((r) => (
                      <label key={r.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="requirement_ids" value={r.id} className="mt-1" />{r.description} <span className="text-xs text-muted">({DIMENSION_LABELS[r.dimension]})</span></label>
                    )) : <p className="text-xs text-amber-800">لا توجد متطلبات إثبات معرّفة لهذا المؤشر.</p>}
                  </fieldset>
                  <Field label="التصنيف الأولي">
                    <select name="classification" className={input} defaultValue="needs_completion">{Object.entries(EVIDENCE_CLASS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </Field>
                  <Field label="ماذا يثبت؟"><textarea name="proves" rows={2} required className={input} /></Field>
                  <Field label="ماذا لا يثبت؟"><textarea name="does_not_prove" rows={2} required className={input} /></Field>
                  <Field label="لماذا اختير؟"><textarea name="why_selected" rows={2} className={input} /></Field>
                </ActionForm>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
