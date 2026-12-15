import Image from "next/image";
import type { Metadata } from "next";
import { ACTION_STEPS, FORM_TEMPLATES } from "@/lib/action/forms";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { submitForm } from "./actions";
import { PublicForm } from "./form";

export const metadata: Metadata = { title: "نموذج — منصة الجاهزية", robots: { index: false, follow: false } };

/** صفحة النموذج العامة: تُفتح بالرابط السري دون تسجيل دخول، وتعرض نموذجا واحدا فقط */
export default async function PublicFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = supabaseAdmin();
  const { data: item } = await db.from("action_items")
    .select("id, title, guidance, assignee_name, due_on, status, responses, review_note, template_key, node_codes, opened_at, school:schools(name_ar)")
    .eq("token", token).maybeSingle();
  const t = item ? FORM_TEMPLATES[item.template_key] : null;

  const shell = (body: React.ReactNode) => (
    <main className="mx-auto max-w-2xl p-4 pb-16">
      <div className="mb-4 flex flex-col items-center">
        <Image src="/logo.png" alt="شعار المدرسة" width={640} height={346} unoptimized className="h-auto w-36" />
      </div>
      {body}
    </main>
  );
  if (!item || !t) return shell(<p className="rounded-xl border border-line bg-white p-6 text-center">الرابط غير صحيح أو أُلغي.</p>);
  if (item.status === "assigned") await db.from("action_items").update({ status: "opened", opened_at: new Date().toISOString() }).eq("id", item.id);

  const school = (item.school as unknown as { name_ar: string } | null)?.name_ar ?? "";
  const closed = ["submitted", "accepted", "cancelled"].includes(item.status);
  const steps = ACTION_STEPS[item.template_key] ?? [];
  return shell(
    <>
      <header className="mb-5 rounded-2xl border border-line bg-white p-5">
        <p className="text-xs text-muted">{school}</p>
        <h1 className="mt-1 text-xl font-bold text-brand-900">{t.title}</h1>
        <p className="mt-1 text-sm">إلى: أ. {item.assignee_name}{item.due_on ? ` · آخر موعد ${item.due_on}` : ""}{item.node_codes?.length ? ` · المؤشر ${item.node_codes.join("، ")}` : ""}</p>
        <p className="mt-3 text-sm leading-7 text-muted">{t.intro}</p>
      </header>
      {item.status === "returned" && item.review_note && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">أُعيد النموذج للتصحيح: {item.review_note}</div>
      )}
      {steps.length > 0 && !closed && (
        <details className="mb-5 rounded-2xl border border-line bg-white p-4" open={item.status !== "returned"}>
          <summary className="cursor-pointer font-semibold text-brand-900">الخطوات قبل التعبئة</summary>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm leading-7">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </details>
      )}
      {closed ? (
        <p className="rounded-xl border border-line bg-white p-6 text-center">{item.status === "cancelled" ? "أُلغي هذا الطلب." : item.status === "accepted" ? "✅ قُبل النموذج. شكرا لك." : "✅ وصل النموذج وهو قيد المراجعة."}</p>
      ) : (
        <div className="rounded-2xl border border-line bg-white p-5">
          <PublicForm action={submitForm.bind(null, token)} fields={t.fields} initial={(item.responses ?? {}) as Record<string, string>} guidance={item.guidance} />
        </div>
      )}
    </>,
  );
}
