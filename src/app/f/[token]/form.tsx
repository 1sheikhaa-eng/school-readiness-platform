"use client";
import { useActionState } from "react";
import type { FormField } from "@/lib/action/forms";
import type { SubmitState } from "./actions";

const inputCls = "w-full rounded-xl border border-line bg-white px-3 py-3 text-base focus:border-brand-600";

export function PublicForm({ action, fields, initial, guidance }: {
  action: (prev: SubmitState, f: FormData) => Promise<SubmitState>;
  fields: FormField[];
  initial: Record<string, string>;
  guidance: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.done) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <p className="text-2xl">✅</p>
        <p className="mt-2 text-lg font-semibold text-emerald-800">وصل النموذج، شكرا لك</p>
        <p className="mt-1 text-sm text-emerald-800">ستراجعه لجنة التميز، وإن احتاج تصحيحا يصلك الرابط نفسه مع الملاحظة.</p>
      </div>
    );
  }
  const values = state?.values ?? initial;
  const errs = new Map((state?.check?.errors ?? []).map((e) => [e.field, e.message]));
  return (
    <form action={formAction} className="space-y-5">
      {state?.check && !state.check.ok && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          لم يُقبل النموذج: {state.check.errors.length} {state.check.errors.length > 2 ? "ملاحظات" : "ملاحظة"} تحتاج تصحيحا (موضحة تحت كل حقل).
        </div>
      )}
      {state?.error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{state.error}</div>}
      {fields.map((f) => {
        const v = values[f.key] ?? "";
        const e = errs.get(f.key);
        const common = { name: f.key, defaultValue: v, "aria-invalid": !!e, className: `${inputCls} ${e ? "border-rose-400" : ""}` };
        if (f.readonlyFromGuidance) {
          return guidance ? (
            <div key={f.key} className="rounded-xl bg-brand-50 p-4 text-sm leading-7 text-brand-900"><span className="font-semibold">{f.label}: </span>{guidance}</div>
          ) : null;
        }
        return (
          <label key={f.key} className="block">
            <span className="mb-1 block text-sm font-medium text-ink">{f.label}{f.required && <span className="text-rose-600"> *</span>}</span>
            {f.type === "textarea" ? <textarea rows={4} {...common} />
              : f.type === "select" ? (
                <select {...common}>
                  <option value="">اختاري…</option>
                  {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : <input type={f.type === "number" ? "text" : f.type} inputMode={f.type === "number" ? "numeric" : undefined} dir={f.type === "url" ? "ltr" : undefined} {...common} />}
            {f.hint && <span className="mt-1 block text-xs text-muted">{f.hint}</span>}
            {e && <span className="mt-1 block text-sm font-medium text-rose-700">✕ {e}</span>}
          </label>
        );
      })}
      <button disabled={pending} className="w-full rounded-xl bg-brand-600 px-4 py-3 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
        {pending ? "جار الفحص والإرسال…" : "إرسال"}
      </button>
    </form>
  );
}
