import Image from "next/image";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { inviteUser } from "../settings/actions";
import { Badge, Card, Field, input, Notice, PageHeader, Stat } from "@/components/ui";
import { hasAnyScope, MANAGERS, requireUser } from "@/lib/auth";
import { EVIDENCE_CLASS_LABELS } from "@/lib/labels";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { VisionAlignment } from "@/components/vision";

export const maxDuration = 60;

/**
 * بوابة المقيّم الخارجي: قراءة فقط، الشواهد المعتمدة وحدها، والملف الإداري دون السري.
 * تعرضها مسؤولة التقويم أيضا بنفس الشكل للمعاينة قبل الزيارة.
 */
export default async function EvaluatorPortal({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const isEval = hasAnyScope(me, ["external_evaluator"]);
  const isPreview = hasAnyScope(me, [...MANAGERS, "school_principal"]);
  if (!isEval && !isPreview) return <Notice tone="warn">هذه البوابة للمقيّم الخارجي.</Notice>;

  const db = supabaseAdmin();
  const allowed = isPreview ? null : me.assignments.filter((a) => a.role === "external_evaluator").map((a) => a.school_id);
  let sq = db.from("schools").select("id, name_ar").eq("is_active", true).order("name_ar");
  if (allowed && !allowed.includes(null)) sq = sq.in("id", allowed as string[]);
  const { data: schools } = await sq;
  const school = schools?.find((s) => s.id === sp.school) ?? schools?.[0];
  if (!school) return <Notice tone="warn">لم تُسند لك مدرسة.</Notice>;

  const { data: cycle } = await db.from("evaluation_cycles").select("id, name, framework_id, visit_date").eq("is_current", true).maybeSingle();
  const [{ data: nodes }, { data: links }, { data: committees }, { data: records }, { data: results }] = await Promise.all([
    db.from("standard_nodes").select("id, parent_id, level, official_code, official_text, sort_order").eq("framework_id", cycle?.framework_id ?? "").order("sort_order"),
    db.from("evidence_links").select("id, node_id, classification, proves, document:documents(id, name, mime_type)").eq("school_id", school.id).eq("status", "approved").eq("needs_rereview", false),
    db.from("committees").select("id, name, kind, purpose, chair_title, secretary_title, formation_ref, plan_ref, members:committee_members(full_name, title, member_role), meetings:committee_meetings(id, held_on, status, decisions:meeting_decisions(status))").eq("school_id", school.id).eq("is_active", true).order("name"),
    db.from("admin_records").select("id, folder_no, folder_title, title, status, owner_name, location_ref, document_id").eq("school_id", school.id).neq("status", "confidential").order("sort_order"),
    db.from("official_results").select("result_text, result_value, issued_on, source_description, node_id").eq("school_id", school.id).is("node_id", null),
  ]);

  const ind = (nodes ?? []).filter((n) => n.level === "indicator");
  const byNode = new Map<string, typeof links>();
  for (const l of links ?? []) byNode.set(l.node_id, [...(byNode.get(l.node_id) ?? []), l]);
  const covered = ind.filter((n) => byNode.has(n.id)).length;
  const strengths = ind
    .map((n) => ({ n, ls: byNode.get(n.id) ?? [] }))
    .filter((x) => x.ls.length >= 2 && x.ls.some((l) => l.classification === "primary_strong"))
    .sort((a, b) => b.ls.length - a.ls.length)
    .slice(0, 8);
  const domains = (nodes ?? []).filter((n) => n.level === "domain");
  const standards = (nodes ?? []).filter((n) => n.level === "standard");
  const meetingsHeld = (committees ?? []).reduce((a, c) => a + (c.meetings ?? []).filter((m: { status: string }) => m.status === "held").length, 0);

  return (
    <>
      <PageHeader
        title={`ملف المدرسة للتقويم الخارجي — ${school.name_ar}`}
        subtitle={isPreview && !isEval ? "معاينة ما يراه المقيّم الخارجي" : undefined}
        actions={(schools?.length ?? 0) > 1 ? (
          <div className="flex gap-2">{schools!.map((s) => <Link key={s.id} href={{ pathname: "/evaluator", query: { school: s.id } }} className={`rounded-full border px-3 py-1 text-sm ${s.id === school.id ? "border-brand-600 bg-brand-50" : "border-line"}`}>{s.name_ar}</Link>)}</div>
        ) : undefined}
      />
      <div className="mb-6 flex items-center gap-4 rounded-2xl border border-line bg-white p-4"><Image src="/logo.png" alt="شعار المدرسة" width={640} height={346} unoptimized className="h-auto w-40" /><div><div className="text-lg font-bold text-brand-900">{school.name_ar}</div><div className="text-sm text-muted">{cycle?.name}</div></div></div>
      <div className="mb-6"><VisionAlignment approvedByCode={new Map(ind.map((n) => [n.official_code ?? "", (byNode.get(n.id) ?? []).length]))} /></div>

      {isPreview && (
        <Card title="🔑 حساب المقيّم الخارجي من هيئة تقويم التعليم والتدريب" className="mb-6">
          <p className="mb-3 text-sm text-muted">تصله دعوة على بريده لتعيين كلمة المرور. يرى هذه الصفحة فقط (الشواهد المعتمدة والملف الإداري دون السري)، ولا يرى المسودات أو الملاحظات الداخلية، وتنتهي صلاحيته في التاريخ المحدد.</p>
          <ActionForm action={inviteUser} submit="إنشاء الحساب وإرسال الدعوة" className="grid gap-3 md:grid-cols-4">
            <input type="hidden" name="role" value="external_evaluator" />
            <input type="hidden" name="reason" value="زيارة التقويم الخارجي" />
            <Field label="اسم المقيّم"><input name="full_name" required className={input} /></Field>
            <Field label="البريد الإلكتروني"><input name="email" type="email" required className={input} dir="ltr" /></Field>
            <Field label="المدرسة"><select name="school_id" className={input}><option value="">المدرستان</option>{schools?.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}</select></Field>
            <Field label="تنتهي الصلاحية في"><input name="valid_until" type="date" required className={input} /></Field>
          </ActionForm>
        </Card>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="📎 شواهد معتمدة" value={<span className="num">{links?.length ?? 0}</span>} tone="good" />
        <Stat label="🎯 مؤشرات مدعومة بشواهد" value={<span className="num">{covered} / {ind.length}</span>} />
        <Stat label="👥 لجان ومجالس" value={<span className="num">{committees?.length ?? 0}</span>} hint={`${meetingsHeld} اجتماعا منعقدا`} />
        <Stat label="🏅 آخر نتيجة رسمية" value={results?.[0]?.result_text ?? "—"} hint={results?.[0]?.source_description} />
      </div>

      {strengths.length > 0 && (
        <Card title="⭐ نقاط القوة الموثقة" className="mb-6">
          <ul className="grid gap-2 md:grid-cols-2">
            {strengths.map(({ n, ls }) => (
              <li key={n.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                <b className="num">{n.official_code}</b> — {n.official_text}
                <div className="mt-1 text-xs text-emerald-800">{ls.length} شواهد معتمدة، منها أساسية قوية</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="📚 الشواهد حسب المجالات والمعايير والمؤشرات" className="mb-6">
        {domains.map((d) => (
          <details key={d.id} className="mb-3 rounded-lg border border-line p-3" open>
            <summary className="cursor-pointer font-semibold text-brand-900">{d.official_code} {d.official_text}</summary>
            {standards.filter((s) => s.parent_id === d.id).map((s) => (
              <div key={s.id} className="mt-3">
                <div className="text-sm font-medium">{s.official_code} {s.official_text}</div>
                <ul className="mt-1 space-y-2">
                  {ind.filter((i) => i.parent_id === s.id).map((i) => {
                    const ls = byNode.get(i.id) ?? [];
                    return (
                      <li key={i.id} className="rounded border border-line p-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="num">{i.official_code}</b> {i.official_text}
                          <Badge tone={ls.length ? "good" : "neutral"}>{ls.length} شاهد</Badge>
                        </div>
                        {ls.length > 0 && (
                          <ul className="mt-1 grid gap-1 md:grid-cols-2">
                            {ls.map((l) => {
                              const doc = l.document as unknown as { id: string; name: string; mime_type: string } | null;
                              return doc ? (
                                <li key={l.id} className="text-xs">
                                  {doc.mime_type.startsWith("image/") ? "🖼️" : "📄"} <a className="text-brand-700 underline" href={`/api/evidence/file/${doc.id}`} target="_blank" rel="noreferrer">{doc.name}</a>{" "}
                                  <span className="text-muted">({EVIDENCE_CLASS_LABELS[l.classification]})</span>
                                </li>
                              ) : null;
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </details>
        ))}
      </Card>

      <Card title="🗂️ الملف الإداري: اللجان والمجالس" className="mb-6">
        <div className="grid gap-3 md:grid-cols-2">
          {(committees ?? []).map((c) => {
            const decisions = (c.meetings ?? []).flatMap((m: { decisions: { status: string }[] }) => m.decisions ?? []);
            return (
              <div key={c.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="font-semibold">{c.name}</div>
                <p className="text-xs text-slate-600">{c.purpose}</p>
                <div className="mt-1 text-xs">
                  {(c.members ?? []).map((m: { full_name: string; title: string | null; member_role: string }) => `${m.full_name}${m.member_role === "chair" ? " (الرئيسة)" : m.member_role === "secretary" ? " (المقررة)" : ""}`).join("، ") || <span className="text-muted">—</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-2 text-xs">
                  <Badge>{(c.meetings ?? []).filter((m: { status: string }) => m.status === "held").length} اجتماع</Badge>
                  <Badge tone="good">{decisions.filter((d: { status: string }) => d.status === "done").length} قرار منجز من {decisions.length}</Badge>
                  {c.formation_ref && <a className="text-brand-700 underline" href={c.formation_ref} target="_blank" rel="noreferrer">قرار التشكيل</a>}
                  {c.plan_ref && <a className="text-brand-700 underline" href={c.plan_ref} target="_blank" rel="noreferrer">الخطة</a>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="🗃️ سجلات المدرسة المتاحة للاطلاع">
        <ul className="grid gap-1 text-sm md:grid-cols-2">
          {(records ?? []).filter((r) => r.status === "present" || r.status === "needs_update").map((r) => (
            <li key={r.id}>
              ✅ {r.title}{r.owner_name ? <span className="text-xs text-muted"> — {r.owner_name}</span> : null}{" "}
              {r.document_id ? <a className="text-xs text-brand-700 underline" href={`/api/evidence/file/${r.document_id}`} target="_blank" rel="noreferrer">فتح</a> : r.location_ref ? <a className="text-xs text-brand-700 underline" href={r.location_ref} target="_blank" rel="noreferrer">فتح</a> : null}
            </li>
          ))}
        </ul>
        {!(records ?? []).some((r) => r.status === "present") && <p className="text-xs text-muted">لم تُحدَّد السجلات الموجودة بعد.</p>}
      </Card>
    </>
  );
}
