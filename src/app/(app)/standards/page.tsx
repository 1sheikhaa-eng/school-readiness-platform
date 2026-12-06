import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, btnGhost, Card, Empty, Field, input, Notice, PageHeader } from "@/components/ui";
import { hasRole, MANAGERS, requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { importFramework, setFrameworkStatus } from "./actions";

const STATUS: Record<string, string> = { draft: "مسودة", active: "معتمد للاستخدام", archived: "مؤرشف" };

export default async function StandardsPage() {
  const me = await requireUser();
  const db = await supabaseServer();
  const { data: fws } = await db.from("standards_frameworks").select("*").order("created_at", { ascending: false });
  const canEdit = hasRole(me, MANAGERS);
  return (
    <>
      <PageHeader title="مكتبة المعايير المرجعية" subtitle="محرك معايير مرن بإصدارات. لا تحتوي المنصة أي معايير مدمجة؛ كل بند يُستورد من الوثيقة الرسمية مع مصدره وصفحته." />
      <Notice tone="warn">
        لا تُخترع رموز أو أوزان أو محكات وتنسب للهيئة. البنود المقترحة من المنصة تظهر دائما بوسم «مقترح (غير رسمي)»، والبنود بلا رمز تظهر بتنبيه يلزم التحقق.
      </Notice>
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card title="الإصدارات المستوردة">
          {fws?.length ? (
            <ul className="divide-y divide-line">
              {fws.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <Link href={`/standards/${f.id}`} className="font-medium text-brand-700 underline-offset-2 hover:underline">{f.title}</Link>
                    <div className="text-xs text-muted">
                      {f.issuer} · الإصدار {f.version_label} {f.approved_on && `· اعتماد ${f.approved_on}`} · المصدر: {f.source_title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={f.status === "active" ? "good" : f.status === "draft" ? "warn" : "neutral"}>{STATUS[f.status]}</Badge>
                    {canEdit && f.status !== "active" && (
                      <form action={setFrameworkStatus}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="active" /><button className={btnGhost}>اعتماد للاستخدام</button></form>
                    )}
                    {canEdit && f.status === "active" && (
                      <form action={setFrameworkStatus}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="archived" /><button className={btnGhost}>أرشفة</button></form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty>لم يُستورد أي إصدار بعد. نزّلي القالب، وعبئيه من الوثيقة الرسمية، ثم استورديه.</Empty>}
        </Card>
        {canEdit && (
          <Card title="استيراد إصدار جديد">
            <a href="/api/standards/template" className={`${btnGhost} mb-4 w-full`}>تنزيل قالب الاستيراد (Excel)</a>
            <ActionForm action={importFramework} submit="تحقق واستيراد" className="space-y-3">
              <Field label="عنوان الإطار"><input name="title" required className={input} /></Field>
              <Field label="الجهة المصدرة"><input name="issuer" required className={input} /></Field>
              <Field label="الإصدار"><input name="version_label" required className={input} /></Field>
              <Field label="تاريخ الاعتماد"><input type="date" name="approved_on" className={input} /></Field>
              <Field label="عنوان الوثيقة المرجعية"><input name="source_title" required className={input} /></Field>
              <Field label="رابط المصدر الرسمي"><input name="source_url" type="url" className={input} dir="ltr" /></Field>
              <Field label="ملف القالب المعبأ" hint="يُرفض الملف كاملا إن وُجد بند رسمي بلا صفحة أو وزن بلا مرجع أو خلل في الهرم.">
                <input name="file" type="file" accept=".xlsx" required className={input} />
              </Field>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}
