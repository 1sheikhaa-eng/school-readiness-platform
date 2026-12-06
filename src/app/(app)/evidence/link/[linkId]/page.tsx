import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, btnGhost, Card, Field, input, Notice, PageHeader } from "@/components/ui";
import { APPROVERS, hasRole, requireUser, REVIEWERS } from "@/lib/auth";
import { nodeLabel } from "@/lib/data/indicators";
import { DIMENSION_LABELS, EVIDENCE_CLASS_LABELS, QUALITY_LABELS, WORKFLOW_LABELS } from "@/lib/labels";
import { evidenceQuality } from "@/lib/scoring/indicator";
import { QUALITY_CRITERIA } from "@/lib/scoring/types";
import { toEvidenceInput } from "@/lib/data/indicators";
import { supabaseServer } from "@/lib/supabase/server";
import { deleteEvidence, transitionEvidence, updateEvidence } from "../../actions";

const SCALE = ["0 منعدم", "1 ضعيف", "2 مقبول", "3 جيد", "4 قوي"];

export default async function EvidenceLinkPage({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params;
  const me = await requireUser();
  const db = await supabaseServer();
  const { data: e } = await db
    .from("evidence_links")
    .select("*, document:documents(id, name, web_view_link, current_version_id, duplicate_of), version:document_versions(id, page_texts, extraction_confidence, created_at), node:standard_nodes(id, official_code, official_text), school:schools(name_ar)")
    .eq("id", linkId)
    .maybeSingle();
  if (!e) notFound();
  const { data: reqs } = await db.from("indicator_requirements").select("*").eq("node_id", e.node_id).order("sort_order");
  const ids = [e.prepared_by, e.reviewed_by, e.approved_by].filter(Boolean);
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const who = (id: string | null) => (id ? people?.find((p) => p.id === id)?.full_name || "—" : "—");
  const doc = e.document as { id: string; name: string; web_view_link: string | null; current_version_id: string | null; duplicate_of: string | null };
  const ver = e.version as { page_texts: string[]; created_at: string } | null;
  const outdated = doc.current_version_id && doc.current_version_id !== e.version_id;
  const q = evidenceQuality(toEvidenceInput(e));
  const canReview = hasRole(me, REVIEWERS, e.school_id) && e.prepared_by !== me.id;
  const canApprove = hasRole(me, APPROVERS, e.school_id) && e.prepared_by !== me.id;
  const isApproved = e.status === "approved";

  return (
    <>
      <PageHeader
        title="بطاقة الشاهد"
        subtitle={<>
          <Link className="text-brand-700 underline" href={`/evidence/${doc.id}`}>{doc.name}</Link> ← {" "}
          <Link className="text-brand-700 underline" href={`/indicators/${e.node_id}?school=${e.school_id}`}>{nodeLabel(e.node as { official_code: string | null; official_text: string })}</Link> · {(e.school as { name_ar: string }).name_ar}
        </>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone={isApproved ? "good" : e.status === "rejected" ? "bad" : "warn"}>{WORKFLOW_LABELS[e.status]}</Badge>
        <Badge>{EVIDENCE_CLASS_LABELS[e.classification]}</Badge>
        <Badge tone={q.value === null ? "neutral" : q.value >= 75 ? "good" : q.value >= 50 ? "warn" : "bad"}>
          جودة الشاهد: {q.value === null ? `غير محسوبة (قُيّم ${q.rated} من 10؛ الحد الأدنى 5)` : `${q.value}%`}
        </Badge>
        <span className="text-xs text-muted">إعداد: {who(e.prepared_by)} · مراجعة: {who(e.reviewed_by)} · اعتماد: {who(e.approved_by)}</span>
      </div>
      {e.review_note && <div className="mb-4"><Notice tone="warn">ملاحظة المراجعة: {e.review_note}</Notice></div>}
      {(outdated || e.needs_rereview) && (
        <div className="mb-4">
          <Notice tone="bad">
            تغيرت الوثيقة بعد إنشاء هذا الشاهد. الحكم مبني على نسخة {ver?.created_at.slice(0, 10)}، ولا يُحتسب الشاهد حتى تُراجع النسخة الجديدة.
            <ActionForm action={transitionEvidence} submit="ربط الشاهد بالنسخة الجديدة وإعادته للمراجعة" submitClass={`${btnGhost} mt-2`}>
              <input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="refresh_version" />
              <input name="review_note" required placeholder="سبب التحديث" className={`${input} mt-2`} />
            </ActionForm>
          </Notice>
        </div>
      )}
      {doc.duplicate_of && <div className="mb-4"><Notice tone="warn">الوثيقة مصنفة نسخة مكررة؛ لن تُحتسب إن صُنّف الشاهد «مكرر».</Notice></div>}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card title="تحليل الشاهد">
          <ActionForm action={updateEvidence} submit="حفظ البطاقة" className="space-y-4">
            <input type="hidden" name="id" value={e.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="التصنيف">
                <select name="classification" defaultValue={e.classification} className={input}>{Object.entries(EVIDENCE_CLASS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </Field>
              <Field label="الصفحات"><input name="pages" defaultValue={(e.pages as number[]).join(", ")} className={input} dir="ltr" /></Field>
              <Field label="تاريخ الممارسة التي يثبتها"><input type="date" name="evidence_date" defaultValue={e.evidence_date ?? ""} className={input} /></Field>
            </div>
            <fieldset>
              <legend className="mb-1 text-xs text-muted">متطلبات الإثبات التي يغطيها</legend>
              {reqs?.map((r) => (
                <label key={r.id} className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="requirement_ids" value={r.id} defaultChecked={(e.requirement_ids as string[]).includes(r.id)} className="mt-1" />
                  {r.description} <span className="text-xs text-muted">({DIMENSION_LABELS[r.dimension]})</span>
                </label>
              ))}
            </fieldset>
            <Field label="المقتطف"><textarea name="excerpt" rows={3} defaultValue={e.excerpt ?? ""} className={input} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ماذا يثبت؟"><textarea name="proves" rows={3} defaultValue={e.proves ?? ""} className={input} /></Field>
              <Field label="ماذا لا يثبت؟"><textarea name="does_not_prove" rows={3} defaultValue={e.does_not_prove ?? ""} className={input} /></Field>
              <Field label="لماذا اختير؟"><textarea name="why_selected" rows={3} defaultValue={e.why_selected ?? ""} className={input} /></Field>
              <Field label="أوجه الضعف"><textarea name="weaknesses" rows={3} defaultValue={e.weaknesses ?? ""} className={input} /></Field>
              <Field label="ما يلزم لاستكماله"><textarea name="needed_to_complete" rows={3} defaultValue={e.needed_to_complete ?? ""} className={input} /></Field>
            </div>
            <fieldset className="rounded-lg border border-line p-3">
              <legend className="px-1 text-sm font-medium">معايير جودة الشاهد (0–4)</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {QUALITY_CRITERIA.map((c) => (
                  <Field key={c} label={QUALITY_LABELS[c]}>
                    <select name={`q_${c}`} defaultValue={e[`q_${c}`] ?? ""} className={input}>
                      <option value="">لم يُقيّم</option>
                      {SCALE.map((l, i) => <option key={i} value={i}>{l}</option>)}
                    </select>
                  </Field>
                ))}
              </div>
            </fieldset>
            {isApproved && <Field label="سبب التعديل (إلزامي لتعديل شاهد معتمد؛ يعيده للمراجعة)"><input name="change_reason" className={input} /></Field>}
          </ActionForm>
        </Card>

        <div className="space-y-6">
          <Card title="سير العمل">
            <div className="space-y-3">
              {["draft", "returned"].includes(e.status) && e.prepared_by === me.id && (
                <ActionForm action={transitionEvidence} submit="إرسال للمراجعة"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="in_review" /></ActionForm>
              )}
              {canReview && ["draft", "in_review"].includes(e.status) && (
                <ActionForm action={transitionEvidence} submit="تأكيد المراجعة"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="reviewed" /></ActionForm>
              )}
              {canApprove && e.status === "reviewed" && (
                <ActionForm action={transitionEvidence} submit="اعتماد الشاهد"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="approved" /></ActionForm>
              )}
              {canReview && !["rejected"].includes(e.status) && (
                <ActionForm action={transitionEvidence} submit="إعادة للتعديل" submitClass={btnGhost}>
                  <input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="returned" />
                  <input name="review_note" required placeholder="ما المطلوب تعديله؟" className={input} />
                </ActionForm>
              )}
              {canReview && e.status !== "rejected" && (
                <ActionForm action={transitionEvidence} submit="رفض الشاهد" submitClass={btnGhost}>
                  <input type="hidden" name="id" value={e.id} /><input type="hidden" name="to" value="rejected" />
                  <input name="review_note" required placeholder="سبب الرفض" className={input} />
                </ActionForm>
              )}
              {e.prepared_by === me.id && <p className="text-xs text-muted">لا تراجعين ولا تعتمدين شاهدا أعددتِه (فصل الإعداد عن المراجعة والاعتماد).</p>}
              {e.status === "draft" && e.prepared_by === me.id && (
                <form action={deleteEvidence}><input type="hidden" name="id" value={e.id} /><button className="text-xs text-rose-700 underline">حذف المسودة</button></form>
              )}
            </div>
          </Card>
          <Card title="موضع الإثبات في الوثيقة">
            <div className="max-h-[60vh] space-y-3 overflow-y-auto">
              {(e.pages as number[]).length ? (e.pages as number[]).map((p) => (
                <div key={p} className="rounded-lg border border-line">
                  <div className="bg-surface px-3 py-1 text-xs font-medium">صفحة {p}</div>
                  <pre className="whitespace-pre-wrap p-3 font-sans text-sm leading-7">{ver?.page_texts?.[p - 1] ?? "— الصفحة غير موجودة في النسخة —"}</pre>
                </div>
              )) : <p className="text-sm text-muted">لم تُحدد صفحات.</p>}
              {doc.web_view_link && <a className="text-sm text-brand-700 underline" href={doc.web_view_link} target="_blank" rel="noreferrer">فتح الوثيقة الأصلية في Drive</a>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
