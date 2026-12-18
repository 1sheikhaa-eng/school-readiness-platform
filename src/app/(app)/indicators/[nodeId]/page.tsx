import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, btnGhost, Card, Field, input, Notice, PageHeader, pct, SchoolPicker, scoreTone, ScoreBar } from "@/components/ui";
import { addRequirement } from "../../standards/actions";
import { approveAssessment, createGap, saveAssessment, saveInterpretation, setOwner } from "../actions";
import { addPaperEvidence, deletePaperEvidence, reviewPaperEvidence } from "../paper-actions";
import { APPROVERS, hasRole, MANAGERS, requireUser, REVIEWERS } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { activeScoringConfig, toAssessmentInput, toEvidenceInput } from "@/lib/data/indicators";
import { suggestGaps } from "@/lib/gaps/suggest";
import { DIMENSION_LABELS, EVIDENCE_CLASS_LABELS, GAP_STATUS_LABELS, GAP_TYPE_LABELS, PROVENANCE_LABELS, STATE_LABELS, WORKFLOW_LABELS } from "@/lib/labels";
import { evidenceQuality, scoreIndicator } from "@/lib/scoring/indicator";
import type { Dimension } from "@/lib/scoring/types";

const FLAG_LABELS: Record<string, string> = {
  no_requirements: "لم تُحدد متطلبات الإثبات",
  judgment_without_evidence: "تقدير دون شاهد معتمد (لا يُحتسب)",
  zero_without_evidence: "صفر غير مثبت بشاهد",
  no_impact_evidence: "لا يوجد إثبات للأثر",
  single_source_type: "الأدلة من نوع مصدر واحد؛ يلزم تحقق متقاطع",
  critical_cap: "سُقفت الجاهزية لوجود فجوة حرجة",
};

const FACTOR_LABELS: Record<string, string> = {
  requirementCoverage: "تغطية المتطلبات",
  sourceDiversity: "تنوع المصادر",
  extractionConfidence: "ثقة الاستخراج",
  ratedEvidence: "الشواهد المقيّمة",
  contradictionPenalty: "خصم التناقضات",
};

function DimTile({ label, d, extra }: { label: string; d: Dimension; extra?: string }) {
  return (
    <div className="rounded-xl border border-line bg-white p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-1 text-right text-xl font-bold">{pct(d.value)}</div>
      <ScoreBar value={d.value} label={label} />
      <div className="mt-2 text-[11px] leading-5 text-muted">
        {d.value !== null && <>البسط <span className="num">{d.numerator}</span> / المقام <span className="num">{d.denominator}</span><br /></>}
        {d.formula}
        {d.note && <div className="text-amber-800">! {d.note}</div>}
        {extra && <div>{extra}</div>}
      </div>
    </div>
  );
}

export default async function IndicatorCard({ params, searchParams }: { params: Promise<{ nodeId: string }>; searchParams: Promise<{ school?: string }> }) {
  const { nodeId } = await params;
  const sp = await searchParams;
  const me = await requireUser();
  const { db, schools, cycle } = await loadContext();
  const school = pickSchool(schools, sp.school);
  const { data: node } = await db.from("standard_nodes").select("*, framework:standards_frameworks(title, version_label, source_title, source_url)").eq("id", nodeId).maybeSingle();
  if (!node || !school) notFound();
  const { data: parents } = await db.from("standard_nodes").select("id, level, official_code, official_text, parent_id").eq("framework_id", node.framework_id).in("level", ["domain", "standard"]);
  const standard = parents?.find((p) => p.id === node.parent_id);
  const domain = parents?.find((p) => p.id === standard?.parent_id);

  const [{ data: reqs }, { data: ev }, { data: assessment }, { data: gaps }, { data: owner }, { data: people }, { data: paper }] = await Promise.all([
    db.from("indicator_requirements").select("*").eq("node_id", nodeId).order("sort_order"),
    db.from("evidence_links").select("*, version:document_versions(extraction_confidence), document:documents(name, current_version_id)").eq("node_id", nodeId).eq("school_id", school.id),
    cycle ? db.from("assessments").select("*").eq("node_id", nodeId).eq("school_id", school.id).eq("cycle_id", cycle.id).is("stage_id", null).maybeSingle() : Promise.resolve({ data: null }),
    db.from("gaps").select("*").eq("node_id", nodeId).eq("school_id", school.id).order("created_at", { ascending: false }),
    db.from("indicator_owners").select("user_id").eq("node_id", nodeId).eq("school_id", school.id).maybeSingle(),
    db.from("profiles").select("id, full_name, email").eq("is_active", true).order("full_name"),
    // قد لا يكون جدول الشواهد الورقية موجودا قبل تشغيل التحديث 8؛ عندها تُعرض قائمة فارغة
    db.from("paper_evidence").select("id, title, location, owner_name, contents, status, review_note, approved_at").eq("node_id", nodeId).eq("school_id", school.id).order("created_at"),
  ]);
  const cfg = await activeScoringConfig(db);
  const openCrit = (gaps ?? []).filter((g) => g.severity >= 4 && ["open", "in_progress"].includes(g.status)).length;
  const evInputs = (ev ?? []).map(toEvidenceInput);
  const score = scoreIndicator(toAssessmentInput(assessment ?? undefined, node.is_critical, openCrit), (reqs ?? []).map((r) => ({ id: r.id, weight: Number(r.internal_weight) })), evInputs, cfg);
  const suggestions = suggestGaps(score, reqs ?? [], evInputs, node.is_critical).filter(
    (s) => !(gaps ?? []).some((g) => g.title === s.title && g.status !== "cancelled"),
  );
  const canAssess = hasRole(me, REVIEWERS, school.id);
  const canApprove = hasRole(me, APPROVERS, school.id) && assessment?.prepared_by !== me.id;
  const isManager = hasRole(me, MANAGERS);
  const excluded = new Map(score.excludedEvidence.map((x) => [x.id, x.reason]));
  const name = (id: string | null) => people?.find((p) => p.id === id)?.full_name || people?.find((p) => p.id === id)?.email || "—";
  const fw = node.framework as { title: string; version_label: string; source_title: string; source_url: string | null };
  const peopleOptions = people?.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>);

  return (
    <>
      <PageHeader
        title="بطاقة التحكيم"
        subtitle={<>{domain?.official_code ?? ""} {domain?.official_text} ← {standard?.official_code ?? ""} {standard?.official_text}</>}
        actions={<SchoolPicker schools={schools} current={school.id} basePath={`/indicators/${nodeId}`} />}
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-start gap-3">
          {node.official_code ? <span className="num rounded bg-brand-50 px-2 py-1 text-sm font-bold text-brand-700">{node.official_code}</span> : <Badge tone="warn">بلا رمز: يلزم التحقق من المرجع</Badge>}
          <p className="flex-1 text-lg leading-8">{node.official_text}</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
          <Badge tone={node.provenance === "official" ? "info" : "warn"}>{PROVENANCE_LABELS[node.provenance]}</Badge>
          <span>المصدر: {fw.source_title} ({fw.version_label}) ص {node.source_page ?? "—"}</span>
          {fw.source_url && <a href={fw.source_url} className="underline" target="_blank" rel="noreferrer">المرجع</a>}
          {node.is_critical && <Badge tone="bad">مؤشر حرج</Badge>}
          <span>المسؤولة: {owner ? name(owner.user_id) : <Badge tone="warn">لم تُحدد</Badge>}</span>
          <span>الحالة: <Badge tone={score.effectiveState === "estimated" ? "info" : "warn"}>{STATE_LABELS[score.effectiveState]}</Badge></span>
          {assessment && <Badge tone={assessment.status === "approved" ? "good" : "warn"}>{WORKFLOW_LABELS[assessment.status]}{assessment.approved_by && ` · ${name(assessment.approved_by)}`}</Badge>}
          {assessment?.needs_review && <Badge tone="bad">تغيرت شواهد بعد الحكم: يحتاج مراجعة</Badge>}
        </div>
        {node.verification_note && <p className="mt-2 text-sm text-amber-800">! {node.verification_note}</p>}
        {node.judgment_criteria && <p className="mt-2 text-sm"><span className="font-medium">محكات الحكم (من المرجع):</span> {node.judgment_criteria}</p>}
        <div className="mt-4 rounded-lg bg-surface p-3 text-sm">
          <div className="mb-1 text-xs font-medium text-muted">التفسير الإجرائي <Badge tone="warn">داخلي غير رسمي</Badge></div>
          {isManager ? (
            <ActionForm action={saveInterpretation} submit="حفظ التفسير" submitClass={btnGhost}>
              <input type="hidden" name="node_id" value={node.id} />
              <textarea name="operational_interpretation" rows={2} defaultValue={node.operational_interpretation ?? ""} className={input} />
            </ActionForm>
          ) : <p>{node.operational_interpretation ?? "—"}</p>}
        </div>
      </Card>

      <section aria-label="الدرجات" className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">الدرجات الداخلية (0–100)</span>
          <span className="text-xs text-muted">{cfg.label}. ليست أوزانا رسمية ولا ضمانا للاعتماد.</span>
          {score.flags.map((f) => <Badge key={f} tone="warn">{FLAG_LABELS[f] ?? f}</Badge>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <DimTile label="اكتمال الشواهد" d={score.completeness} />
          <DimTile label="جودة الشواهد" d={score.quality} />
          <DimTile label="تحقق الممارسة" d={score.practice} />
          <DimTile label="النتائج والأثر" d={score.impact} />
          <DimTile label="الجاهزية الداخلية" d={score.readiness} extra={`تغطية البيانات ${score.readiness.coverage}%${score.readiness.capReason ? ` · ${score.readiness.capReason}` : ""}`} />
          <DimTile label="الثقة في الحكم" d={score.confidence} extra={Object.entries(score.confidence.factors).map(([k, v]) => `${FACTOR_LABELS[k] ?? k}: ${v}`).join(" · ")} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="متطلبات الإثبات">
          <ul className="space-y-2 text-sm">
            {reqs?.map((r) => {
              const cov = evInputs.filter((e) => score.countedEvidence.includes(e.id) && e.requirementIds.includes(r.id));
              return (
                <li key={r.id} className="flex items-start justify-between gap-2">
                  <span>{r.description} <span className="text-xs text-muted">({DIMENSION_LABELS[r.dimension]} · وزن داخلي {r.internal_weight}{r.provenance !== "official" ? " · مقترح" : ` · رسمي ص ${r.source_page}`})</span></span>
                  {cov.length ? <Badge tone="good">مغطى ({cov.length})</Badge> : <Badge tone="bad">غير مغطى</Badge>}
                </li>
              );
            })}
          </ul>
          
          {isManager && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-brand-700">إضافة متطلب إثبات</summary>
              <ActionForm action={addRequirement} submit="إضافة" className="mt-2 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="node_id" value={node.id} />
                <Field label="الوصف"><input name="description" required className={input} /></Field>
                <Field label="البعد"><select name="dimension" className={input}>{Object.entries(DIMENSION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="المصدر"><select name="provenance" className={input}><option value="platform_suggested">مقترح (غير رسمي)</option><option value="official">رسمي (يتطلب الصفحة)</option><option value="school_defined">داخلي للمجمع</option></select></Field>
                <Field label="الصفحة في المرجع"><input name="source_page" className={input} /></Field>
                <Field label="الوزن الداخلي"><input name="internal_weight" type="number" step="0.5" min="0.5" defaultValue="1" className={input} /></Field>
              </ActionForm>
            </details>
          )}
        </Card>

        <Card title={`الشواهد (${ev?.length ?? 0})`} aside={<Link href="/evidence" className="text-sm text-brand-700 underline">ربط شاهد من الوثائق</Link>}>
          {ev?.length ? (
            <ul className="divide-y divide-line text-sm">
              {ev.map((e) => {
                const q = evidenceQuality(toEvidenceInput(e)).value;
                return (
                  <li key={e.id} className="py-2">
                    <Link href={`/evidence/link/${e.id}`} className="font-medium text-brand-700 underline">{(e.document as { name: string }).name}</Link>
                    <span className="text-xs text-muted"> · ص {(e.pages as number[]).join("، ") || "—"}</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge>{EVIDENCE_CLASS_LABELS[e.classification]}</Badge>
                      <Badge tone={e.status === "approved" ? "good" : "warn"}>{WORKFLOW_LABELS[e.status]}</Badge>
                      <Badge tone={scoreTone(q)}>جودة {pct(q)}</Badge>
                      {excluded.has(e.id) ? <Badge tone="bad">مستبعد: {excluded.get(e.id)}</Badge> : <Badge tone="good">محتسب</Badge>}
                    </div>
                    {e.proves && <p className="mt-1 text-xs"><b>يثبت:</b> {e.proves}</p>}
                    {e.does_not_prove && <p className="text-xs"><b>لا يثبت:</b> {e.does_not_prove}</p>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-muted">لا توجد شواهد مرتبطة بعد.</p>}
        </Card>

        <Card title={`📁 الشواهد الورقية (${paper?.length ?? 0})`} className="xl:col-span-2" aside={<a href={`/api/generate?kind=paper_index&school=${school.id}`} className="text-sm text-brand-700 underline">فهرس الملفات الورقية للطباعة</a>}>
          <p className="mb-3 text-xs text-muted">إذا كان الشاهد ملفا أو مجلدا ورقيا في المدرسة سجّليه هنا مع مكانه. لا يظهر للمقيّم الخارجي إلا بعد اعتماد القائدة أو مسؤولة الجودة، ويظهر له مكان الملف ليطلبه أثناء الزيارة.</p>
          {paper?.length ? (
            <ul className="mb-4 divide-y divide-line text-sm">
              {paper.map((pe) => (
                <li key={pe.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{pe.title}</span>
                    <Badge tone={pe.status === "approved" ? "good" : pe.status === "rejected" ? "bad" : "warn"}>{pe.status === "approved" ? "معتمد" : pe.status === "rejected" ? "مرفوض" : "بانتظار الاعتماد"}</Badge>
                    <a href={`/api/generate?kind=paper&id=${pe.id}&school=${school.id}`} className="text-xs text-brand-700 underline">غلاف الملف للطباعة</a>
                  </div>
                  <div className="text-xs text-muted">📍 {pe.location}{pe.owner_name ? ` · المسؤولة: ${pe.owner_name}` : ""}</div>
                  {pe.contents && <p className="text-xs">{pe.contents}</p>}
                  {pe.review_note && <p className="text-xs text-rose-700">ملاحظة المراجعة: {pe.review_note}</p>}
                  <div className="mt-1 flex flex-wrap items-start gap-3">
                    {hasRole(me, APPROVERS, school.id) && (
                      <ActionForm action={reviewPaperEvidence} submit="حفظ القرار" submitClass={btnGhost} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={pe.id} /><input type="hidden" name="node_id" value={node.id} />
                        <div className="w-40"><select name="status" defaultValue={pe.status === "pending" ? "approved" : pe.status} className={input}><option value="approved">اعتماد</option><option value="rejected">رفض</option><option value="pending">إعادة للمراجعة</option></select></div>
                        <div className="w-56"><input name="review_note" placeholder="ملاحظة (إلزامية عند الرفض)" defaultValue={pe.review_note ?? ""} className={input} /></div>
                      </ActionForm>
                    )}
                    {canAssess && (
                      <ActionForm action={deletePaperEvidence} submit="حذف" submitClass="text-xs text-rose-700 underline">
                        <input type="hidden" name="id" value={pe.id} /><input type="hidden" name="node_id" value={node.id} />
                      </ActionForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="mb-3 text-sm text-muted">لا توجد شواهد ورقية مسجلة لهذا المؤشر.</p>}
          {canAssess && (
            <details>
              <summary className="cursor-pointer text-sm text-brand-700">إضافة شاهد ورقي</summary>
              <ActionForm action={addPaperEvidence} submit="تسجيل الشاهد الورقي" className="mt-3 grid gap-3 md:grid-cols-2">
                <input type="hidden" name="node_id" value={node.id} /><input type="hidden" name="school_id" value={school.id} />
                <Field label="اسم الملف أو المجلد"><input name="title" required placeholder="مثال: ملف خطة التوجيه الطلابي 1448" className={input} /></Field>
                <Field label="مكانه في المدرسة"><input name="location" required placeholder="مثال: مكتب الموجهة — الخزانة 2 — الرف الأول" className={input} /></Field>
                <Field label="المسؤولة عنه"><input name="owner_name" className={input} /></Field>
                <Field label="محتوياته باختصار" hint="سطر لكل محتوى؛ تظهر في غلاف الملف كقائمة تحقق"><textarea name="contents" rows={3} className={input} /></Field>
              </ActionForm>
            </details>
          )}
        </Card>

        <Card title="الحكم على المؤشر" className="xl:col-span-2">
          {!cycle ? <Notice tone="warn">أنشئي دورة تقويمية حالية أولا.</Notice> : canAssess ? (
            <>
              <ActionForm action={saveAssessment} submit="حفظ الحكم وإرساله للاعتماد" className="grid gap-3 md:grid-cols-2">
                <input type="hidden" name="node_id" value={node.id} />
                <input type="hidden" name="school_id" value={school.id} />
                <Field label="حالة التقويم">
                  <select name="state" defaultValue={assessment?.state ?? "not_evaluated"} className={input}>{Object.entries(STATE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                </Field>
                <Field label="مستوى تحقق الممارسة (0–4)" hint="لا يُحتسب دون شاهد داعم معتمد">
                  <select name="practice_level" defaultValue={assessment?.practice_level ?? ""} className={input}>
                    <option value="">—</option>{[0, 1, 2, 3, 4].map((i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </Field>
                <Field label="مبرر مستوى الممارسة (إلزامي مع المستوى)"><textarea name="practice_rationale" rows={2} defaultValue={assessment?.practice_rationale ?? ""} className={input} /></Field>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="impact_applicable" defaultChecked={assessment?.impact_applicable ?? true} /> قياس الأثر منطبق على هذا المؤشر</label>
                  <Field label="مستوى النتائج والأثر (0–4)">
                    <select name="impact_level" defaultValue={assessment?.impact_level ?? ""} className={input}><option value="">لا يوجد إثبات</option>{[0, 1, 2, 3, 4].map((i) => <option key={i} value={i}>{i}</option>)}</select>
                  </Field>
                </div>
                <Field label="مبرر مستوى الأثر"><textarea name="impact_rationale" rows={2} defaultValue={assessment?.impact_rationale ?? ""} className={input} /></Field>
                <Field label="الممارسة المتوقع تحققها"><textarea name="expected_practice" rows={2} defaultValue={assessment?.expected_practice ?? ""} className={input} /></Field>
                <Field label="أسئلة التحقق"><textarea name="verification_questions" rows={2} defaultValue={assessment?.verification_questions ?? ""} className={input} /></Field>
                <Field label="الحكم النقدي"><textarea name="critical_judgment" rows={3} defaultValue={assessment?.critical_judgment ?? ""} className={input} /></Field>
                <Field label="التناقضات المكتشفة (تخفض الثقة)"><textarea name="contradictions" rows={2} defaultValue={assessment?.contradictions ?? ""} className={input} /></Field>
                {assessment?.practice_level !== null && assessment?.practice_level !== undefined && (
                  <Field label="مبرر تعديل الحكم (إلزامي عند تغيير الدرجة أو الحالة)"><input name="change_reason" className={input} /></Field>
                )}
              </ActionForm>
              {assessment && assessment.status !== "approved" && canApprove && (
                <div className="mt-4 border-t border-line pt-4">
                  <ActionForm action={approveAssessment} submit="اعتماد الحكم"><input type="hidden" name="id" value={assessment.id} /></ActionForm>
                </div>
              )}
            </>
          ) : <p className="text-sm">{assessment?.critical_judgment ?? "لم يُصدر حكم بعد."}</p>}
          {hasRole(me, APPROVERS, school.id) && (
            <div className="mt-4 border-t border-line pt-4">
              <ActionForm action={setOwner} submit="تحديد المسؤولة" submitClass={btnGhost} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="node_id" value={node.id} /><input type="hidden" name="school_id" value={school.id} />
                <Field label="مسؤولة متابعة المؤشر في هذه المدرسة"><select name="user_id" required defaultValue={owner?.user_id ?? ""} className={input}><option value="" disabled>— اختاري —</option>{peopleOptions}</select></Field>
              </ActionForm>
            </div>
          )}
        </Card>

        <Card title="الفجوات" className="xl:col-span-2">
          {gaps?.length ? (
            <ul className="mb-4 divide-y divide-line text-sm">
              {gaps.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/gaps/${g.id}`} className="text-brand-700 underline">{g.title}</Link>
                  <span className="flex gap-1"><Badge>{GAP_TYPE_LABELS[g.gap_type]}</Badge><Badge tone={g.status === "verified_closed" ? "good" : "warn"}>{GAP_STATUS_LABELS[g.status]}</Badge><Badge tone={g.severity >= 4 ? "bad" : "neutral"}>خطورة {g.severity}</Badge></span>
                </li>
              ))}
            </ul>
          ) : null}
          {canAssess && suggestions.length > 0 && (
            <div className="mb-4 space-y-2">
              <p className="text-xs text-muted">فجوات مقترحة من التحليل (لا تُسجل إلا بعد اعتمادك):</p>
              {suggestions.map((sg) => (
                <ActionForm key={sg.key} action={createGap} submit="تسجيل هذه الفجوة" submitClass={btnGhost} className="rounded-lg border border-dashed border-line p-3 text-sm">
                  <input type="hidden" name="node_id" value={node.id} /><input type="hidden" name="school_id" value={school.id} />
                  {Object.entries(sg).filter(([k]) => k !== "key").map(([k, v]) => <input key={k} type="hidden" name={k} value={String(v)} />)}
                  <input type="hidden" name="root_cause_hypothesis" value="فرضية: يحتاج السبب الجذري إلى تحقق" />
                  <div className="font-medium">{sg.title} <Badge>{GAP_TYPE_LABELS[sg.gap_type]}</Badge></div>
                  <div className="text-xs text-muted">{sg.what_is_missing} المعالجة المقترحة: {sg.remediation}</div>
                </ActionForm>
              ))}
            </div>
          )}
          {canAssess && (
            <details>
              <summary className="cursor-pointer text-sm text-brand-700">تسجيل فجوة يدويا</summary>
              <ActionForm action={createGap} submit="تسجيل الفجوة" className="mt-3 grid gap-3 md:grid-cols-2">
                <input type="hidden" name="node_id" value={node.id} /><input type="hidden" name="school_id" value={school.id} />
                <Field label="نوع الفجوة"><select name="gap_type" className={input}>{Object.entries(GAP_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="العنوان"><input name="title" required className={input} /></Field>
                <Field label="ماذا ينقص؟"><textarea name="what_is_missing" required rows={2} className={input} /></Field>
                <Field label="لماذا يعد نقصا؟"><textarea name="why_it_matters" required rows={2} className={input} /></Field>
                <Field label="السبب الجذري المثبت (بدليل)"><textarea name="root_cause_confirmed" rows={2} className={input} /></Field>
                <Field label="فرضية السبب (تحتاج تحقق)"><textarea name="root_cause_hypothesis" rows={2} className={input} /></Field>
                <Field label="كيف يعالج؟"><textarea name="remediation" rows={2} className={input} /></Field>
                <Field label="الموارد اللازمة"><textarea name="resources_needed" rows={2} className={input} /></Field>
                <Field label="المخرج المتوقع"><input name="expected_output" className={input} /></Field>
                <Field label="الشاهد الذي يثبت الإنجاز"><input name="completion_evidence" className={input} /></Field>
                <Field label="كيف نتحقق من الأثر؟"><input name="impact_verification" className={input} /></Field>
                <Field label="المسؤول"><select name="owner_id" className={input}><option value="">—</option>{peopleOptions}</select></Field>
                <Field label="الموعد"><input type="date" name="due_date" className={input} /></Field>
                <div className="grid grid-cols-3 gap-2">
                  {(["severity", "urgency", "impact"] as const).map((k) => (
                    <Field key={k} label={{ severity: "الخطورة", urgency: "الإلحاح", impact: "الأثر" }[k]}>
                      <select name={k} defaultValue="2" className={input}>{[1, 2, 3, 4].map((i) => <option key={i}>{i}</option>)}</select>
                    </Field>
                  ))}
                </div>
              </ActionForm>
            </details>
          )}
        </Card>
      </div>
    </>
  );
}
