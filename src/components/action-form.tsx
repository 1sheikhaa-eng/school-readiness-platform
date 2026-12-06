"use client";
import { useActionState, type ReactNode } from "react";

type Result = { ok?: string; error?: string } | null;

/** نموذج يرسل إلى إجراء خادم ويعرض نتيجته (نجاح أو سبب الرفض من قواعد الحوكمة) */
export function ActionForm({
  action,
  children,
  submit = "حفظ",
  className = "",
  submitClass = "inline-flex items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50",
}: {
  action: (prev: Result, f: FormData) => Promise<Result>;
  children: ReactNode;
  submit?: string;
  className?: string;
  submitClass?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={submitClass} disabled={pending}>{pending ? "جار التنفيذ…" : submit}</button>
        <span role="status" aria-live="polite" className="text-sm">
          {state?.error && <span className="text-rose-700">✕ {state.error}</span>}
          {state?.ok && <span className="text-emerald-700">✓ {state.ok}</span>}
        </span>
      </div>
    </form>
  );
}
