import { ActionForm } from "@/components/action-form";
import { input } from "@/components/ui";
import { FORM_TEMPLATES } from "@/lib/action/forms";
import { assignForm } from "./actions";

/** صندوق إسناد نموذج لمنسوبة: الاسم والصفة والجوال والموعد */
export function AssignBox({ schoolId, templateKey, codes, guidanceOptions, guidance, title, label }: {
  schoolId: string; templateKey: string; codes: string[]; guidanceOptions?: string[]; guidance?: string; title?: string; label?: string;
}) {
  const t = FORM_TEMPLATES[templateKey];
  return (
    <details className="rounded-xl border border-line bg-surface/60 p-3">
      <summary className="cursor-pointer text-sm font-medium text-brand-700">👤 {label ?? `إسناد «${t.title}»`}</summary>
      <ActionForm action={assignForm} submit="إسناد وإنشاء الرابط" className="mt-3 grid gap-2 md:grid-cols-2">
        <input type="hidden" name="school_id" value={schoolId} />
        <input type="hidden" name="template_key" value={templateKey} />
        <input type="hidden" name="codes" value={codes.join(",")} />
        {title && <input type="hidden" name="title" value={title} />}
        {guidanceOptions?.length ? (
          <label className="md:col-span-2 text-xs text-muted">المطلوب تنفيذه وتوثيقه
            <select name="guidance" className={input} defaultValue={guidanceOptions[0]}>
              {guidanceOptions.map((g) => <option key={g} value={g}>{g.length > 140 ? `${g.slice(0, 140)}…` : g}</option>)}
            </select>
          </label>
        ) : guidance ? <input type="hidden" name="guidance" value={guidance} /> : null}
        <input name="assignee_name" required list="staff-names" placeholder={`اسم المكلفة (${t.assigneeHint})`} className={input} />
        <input name="assignee_title" placeholder="الصفة: مثل الموجهة الصحية" className={input} defaultValue={t.assigneeHint} />
        <input name="assignee_phone" inputMode="tel" placeholder="الجوال (اختياري، لإرسال الرابط بواتساب)" className={input} />
        <input name="due_on" type="date" className={input} aria-label="موعد التسليم" />
      </ActionForm>
    </details>
  );
}
