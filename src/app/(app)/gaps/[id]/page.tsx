import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, input, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { nodeLabel } from "@/lib/data/indicators";
import { GAP_STATUS_LABELS, GAP_TYPE_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { createTask, updateGap } from "../actions";

export default async function GapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();
  const db = await supabaseServer();
  const { data: g } = await db.from("gaps").select("*, node:standard_nodes(id, official_code, official_text), school:schools(name_ar)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const [{ data: tasks }, { data: people }] = await Promise.all([
    db.from("tasks").select("*, owner:profiles!tasks_owner_id_fkey(full_name)").eq("gap_id", id).order("created_at"),
    db.from("profiles").select("id, full_name, email").eq("is_active", true).order("full_name"),
  ]);
  const node = g.node as { id: string; official_code: string | null; official_text: string };
  const rows: [string, string | null][] = [
    ["ماذا ينقص؟", g.what_is_missing], ["لماذا يعد نقصا؟", g.why_it_matters], ["السبب الجذري المثبت", g.root_cause_confirmed],
    ["فرضية السبب (تحتاج تحقق)", g.root_cause_hypothesis], ["كيف يعالج؟", g.remediation], ["الموارد اللازمة", g.resources_needed],
    ["المخرج المتوقع", g.expected_output], ["الشاهد الذي يثبت الإنجاز", g.completion_evidence], ["كيف نتحقق من الأثر؟", g.impact_verification],
  ];
  const peopleOptions = people?.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>);
  return (
    <>
      <PageHeader title={g.title} subtitle={<><Link className="text-brand-700 underline" href={`/indicators/${node.id}?school=${g.school_id}`}>{nodeLabel(node)}</Link> · {(g.school as { name_ar: string }).name_ar}</>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge>{GAP_TYPE_LABELS[g.gap_type]}</Badge><Badge tone="warn">{GAP_STATUS_LABELS[g.status]}</Badge>
        <Badge>خطورة {g.severity}/4</Badge><Badge>إلحاح {g.urgency}/4</Badge><Badge>أثر {g.impact}/4</Badge>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="خطة المعالجة">
          <dl className="space-y-3 text-sm">{rows.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v || <span className="text-amber-800">لم يُحدد</span>}</dd></div>)}</dl>
        </Card>
        <Card title="تحديث الفجوة">
          <ActionForm action={updateGap} submit="حفظ" className="grid gap-3">
            <input type="hidden" name="id" value={g.id} />
            <Field label="الحالة"><select name="status" defaultValue={g.status} className={input}>{Object.entries(GAP_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="المسؤول"><select name="owner_id" defaultValue={g.owner_id ?? ""} className={input}><option value="">—</option>{peopleOptions}</select></Field>
            <Field label="الموعد"><input type="date" name="due_date" defaultValue={g.due_date ?? ""} className={input} /></Field>
            <Field label="المعالجة"><textarea name="remediation" rows={2} defaultValue={g.remediation ?? ""} className={input} /></Field>
            <Field label="السبب الجذري المثبت"><textarea name="root_cause_confirmed" rows={2} defaultValue={g.root_cause_confirmed ?? ""} className={input} /></Field>
            <Field label="فرضية السبب"><textarea name="root_cause_hypothesis" rows={2} defaultValue={g.root_cause_hypothesis ?? ""} className={input} /></Field>
            <Field label="ملاحظة التحديث / نتيجة التحقق من الأثر (إلزامية للإغلاق)"><input name="change_reason" className={input} /></Field>
          </ActionForm>
        </Card>
        <Card title="المهام" className="xl:col-span-2">
          <ul className="mb-4 divide-y divide-line text-sm">
            {tasks?.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{t.title} <span className="text-xs text-muted">· {(t.owner as { full_name: string } | null)?.full_name ?? "بلا مسؤول"} · {t.due_date ?? "بلا موعد"}</span></span>
                <Badge tone={t.status === "done" ? "good" : "warn"}>{TASK_STATUS_LABELS[t.status]}</Badge>
              </li>
            ))}
          </ul>
          <ActionForm action={createTask} submit="إسناد مهمة" className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="gap_id" value={g.id} /><input type="hidden" name="node_id" value={node.id} /><input type="hidden" name="school_id" value={g.school_id} />
            <Field label="المهمة"><input name="title" required className={input} /></Field>
            <Field label="المسؤول"><select name="owner_id" required className={input}>{peopleOptions}</select></Field>
            <Field label="الموعد"><input type="date" name="due_date" required className={input} /></Field>
            <Field label="الشاهد المتوقع عند الإنجاز"><input name="expected_evidence" required defaultValue={g.completion_evidence ?? ""} className={input} /></Field>
            <Field label="التفاصيل"><textarea name="description" rows={2} className={input} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
