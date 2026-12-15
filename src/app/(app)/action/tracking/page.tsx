import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, btnGhost, Card, Empty, input, Notice, PageHeader, SchoolPicker, Stat, type Tone } from "@/components/ui";
import { REVIEWERS, hasAnyScope, requireUser } from "@/lib/auth";
import { appBaseUrl } from "@/lib/base-url";
import { loadContext, pickSchool } from "@/lib/data/context";
import { FORM_TEMPLATES } from "@/lib/action/forms";
import { loadActionItems, type ActionItem } from "@/lib/action/load";
import { ShareMessage } from "../../followup/share";
import { reviewItem } from "../actions";

const STATUS: Record<ActionItem["status"], { l: string; t: Tone; order: number }> = {
  submitted: { l: "أُرسل وينتظر مراجعتك", t: "info", order: 0 },
  returned: { l: "أُعيد للتصحيح", t: "warn", order: 1 },
  opened: { l: "فُتح ولم يُرسل", t: "warn", order: 2 },
  assigned: { l: "أُسند ولم يُفتح", t: "neutral", order: 3 },
  accepted: { l: "مقبول", t: "good", order: 4 },
  cancelled: { l: "ملغى", t: "neutral", order: 5 },
};

function message(i: ActionItem, url: string) {
  const t = FORM_TEMPLATES[i.template_key];
  return [
    `السلام عليكم أ. ${i.assignee_name}`,
    `نأمل تعبئة نموذج «${t?.title ?? i.title}»${i.node_codes.length ? ` للمؤشر ${i.node_codes.join("، ")}` : ""}.`,
    i.guidance ? `المطلوب: ${i.guidance}` : "",
    i.due_on ? `آخر موعد: ${i.due_on}` : "",
    "النموذج قصير، ويفتح من الجوال دون تسجيل دخول، وفيه الخطوات المطلوبة:",
    url,
    "ملاحظة: النموذج لا يقبل الإجابات العامة أو المنسوخة، ويحتاج رابط الشاهد من الدرايف.",
  ].filter(Boolean).join("\n");
}

export default async function TrackingPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const { db, schools } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!school) return <Notice tone="warn">لا توجد مدرسة.</Notice>;
  const canReview = hasAnyScope(user, REVIEWERS);
  const { items, missingTable } = await loadActionItems(db, school.id);
  const sorted = [...items].sort((a, b) => STATUS[a.status].order - STATUS[b.status].order);
  const today = new Date().toISOString().slice(0, 10);
  const late = items.filter((i) => i.due_on && i.due_on < today && !["accepted", "cancelled", "submitted"].includes(i.status));
  const n = (s: ActionItem["status"]) => items.filter((i) => i.status === s).length;

  return (
    <>
      <PageHeader title="متابعة النماذج المسندة" subtitle="من كُلفت بماذا، وأين وصلت، ومراجعة ما أُرسل." actions={<>
        <SchoolPicker schools={schools} current={school.id} basePath="/action/tracking" />
        <Link href={`/action?school=${school.id}`} className={btnGhost}>← محلل النواقص</Link>
      </>} />
      {missingTable && <Notice tone="warn">شغّلي تحديث قاعدة البيانات 7 لتفعيل الإسناد.</Notice>}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="تنتظر مراجعتك" value={n("submitted")} tone="info" icon="📥" />
        <Stat label="لم تُنجز بعد" value={n("assigned") + n("opened") + n("returned")} tone="warn" icon="⏳" />
        <Stat label="متأخرة عن موعدها" value={late.length} tone="bad" icon="⏰" />
        <Stat label="مقبولة" value={n("accepted")} tone="good" icon="✓" />
        <Stat label="محاولات رُفضت آليا" value={items.reduce((s, i) => s + Math.max(0, i.attempts - (i.submitted_at ? 1 : 0)), 0)} tone="neutral" icon="⛔" hint="إجابات عامة أو منسوخة منعها الفحص" />
      </div>
      {!sorted.length && <Empty>لم يُسند أي نموذج بعد. أسندي من صفحة محلل النواقص.</Empty>}
      <div className="space-y-3">
        {sorted.map((i) => {
          const t = FORM_TEMPLATES[i.template_key];
          const url = `${appBaseUrl()}/f/${i.token}`;
          const isLate = late.includes(i);
          return (
            <Card key={i.id} title={<span className="flex flex-wrap items-center gap-2">{i.title} <Badge tone={STATUS[i.status].t}>{STATUS[i.status].l}</Badge>{isLate && <Badge tone="bad">متأخرة</Badge>}</span>}
              aside={<span className="text-xs text-muted">{i.node_codes.join("، ")}</span>}>
              <p className="text-sm">👤 {i.assignee_name}{i.assignee_title ? ` — ${i.assignee_title}` : ""}{i.due_on ? ` · الموعد ${i.due_on}` : ""}{i.attempts ? ` · محاولات الإرسال ${i.attempts}` : ""}</p>
              {i.guidance && <p className="mt-1 text-sm text-muted">المطلوب: {i.guidance}</p>}
              {i.review_note && <p className="mt-1 text-sm text-amber-800">ملاحظة المراجعة: {i.review_note}</p>}

              {["assigned", "opened", "returned"].includes(i.status) && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-brand-700">🔗 الرابط ورسالة الإرسال</summary>
                  <div className="mt-2"><ShareMessage text={message(i, url)} phone={i.assignee_phone ?? undefined} /></div>
                </details>
              )}

              {(i.status === "submitted" || i.status === "accepted") && (
                <details className="mt-3" open={i.status === "submitted"}>
                  <summary className="cursor-pointer text-sm text-brand-700">📄 الإجابات {i.submitted_at ? `(أُرسلت ${i.submitted_at.slice(0, 10)})` : ""}</summary>
                  <dl className="mt-2 grid gap-2 text-sm md:grid-cols-2">
                    {(t?.fields ?? []).filter((f) => !f.readonlyFromGuidance && i.responses[f.key]).map((f) => (
                      <div key={f.key} className="rounded-lg bg-surface p-2">
                        <dt className="text-xs text-muted">{f.label}</dt>
                        <dd className="whitespace-pre-wrap">{f.type === "url" ? <a href={i.responses[f.key]} target="_blank" rel="noopener noreferrer" className="underline break-all">{i.responses[f.key]}</a> : i.responses[f.key]}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-xs text-emerald-700">✓ اجتاز الفحص الآلي (لا فراغ ولا عموميات ولا نسخ ولا تواريخ خارج العام). افتحي رابط الشاهد وتأكدي أنه يثبت ما كُتب قبل القبول.</p>
                </details>
              )}

              {i.status === "accepted" && (
                <a href={`/api/generate?kind=report&item=${i.id}&school=${school.id}`} className={`${btnGhost} mt-3`}>⬇️ تقرير التنفيذ (Word) لرفعه في مجلد الشواهد</a>
              )}

              {canReview && !["accepted", "cancelled"].includes(i.status) && (
                <ActionForm action={reviewItem} submit="تنفيذ القرار" className="mt-3 grid gap-2 md:grid-cols-[12rem_1fr]">
                  <input type="hidden" name="id" value={i.id} />
                  <select name="decision" className={input} defaultValue={i.status === "submitted" ? "accepted" : "cancelled"}>
                    {i.status === "submitted" && <option value="accepted">قبول</option>}
                    {i.status === "submitted" && <option value="returned">إعادة للتصحيح</option>}
                    <option value="cancelled">إلغاء الإسناد</option>
                  </select>
                  <input name="review_note" className={input} placeholder="ملاحظة (إلزامية عند الإعادة: ما الذي يجب تصحيحه؟)" />
                </ActionForm>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
