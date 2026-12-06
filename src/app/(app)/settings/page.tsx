import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Field, input, PageHeader } from "@/components/ui";
import { hasRole, MANAGERS, requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { addRole, addSchool, addStage, addYearAndCycle, inviteUser, removeRole, updateCycle } from "./actions";

export default async function SettingsPage() {
  const me = await requireUser();
  const isManager = hasRole(me, MANAGERS);
  const db = await supabaseServer();
  const [{ data: schools }, { data: stages }, { data: cycles }, { data: frameworks }, { data: profiles }, { data: roles }] = await Promise.all([
    db.from("schools").select("*").order("name_ar"),
    db.from("stages").select("*").order("sort_order"),
    db.from("evaluation_cycles").select("*, year:academic_years(label)").order("created_at", { ascending: false }),
    db.from("standards_frameworks").select("id,title,version_label,status").order("created_at", { ascending: false }),
    db.from("profiles").select("id, full_name, email, is_active").order("full_name"),
    db.from("role_assignments").select("*").order("created_at"),
  ]);
  const schoolName = (id: string | null) => (id ? schools?.find((s) => s.id === id)?.name_ar ?? "—" : "كل المجمع");
  const schoolOptions = (
    <>
      <option value="">كل المجمع</option>
      {schools?.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
    </>
  );
  const roleOptions = Object.entries(ROLE_LABELS)
    .filter(([r]) => isManager || ["teacher", "team_member", "tech_admin"].includes(r))
    .map(([r, l]) => <option key={r} value={r}>{l}</option>);

  return (
    <>
      <PageHeader title="الهيكل المؤسسي والمستخدمون" subtitle="المدارس والمراحل والدورات التقويمية والأدوار. كل تعديل يُسجل في السجل الرقابي." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="مدارس المجمع">
          {schools?.length ? (
            <ul className="mb-4 divide-y divide-line text-sm">
              {schools.map((s) => (
                <li key={s.id} className="py-2">
                  <div className="font-medium">{s.name_ar} {s.name_en && <span className="text-muted">({s.name_en})</span>}</div>
                  <div className="text-xs text-muted">
                    ترخيص: {s.license_no ?? "—"} · المناهج: {s.curricula.join("، ") || "—"} · المراحل:{" "}
                    {stages?.filter((st) => st.school_id === s.id).map((st) => st.name_ar).join("، ") || "لم تُضف"}
                  </div>
                </li>
              ))}
            </ul>
          ) : <div className="mb-4"><Empty>لم تُضف أي مدرسة بعد. ابدئي بإضافة مدارس المجمع كما في تراخيصها.</Empty></div>}
          <ActionForm action={addSchool} submit="إضافة مدرسة" className="grid gap-3 sm:grid-cols-2">
            <Field label="اسم المدرسة بالعربية"><input name="name_ar" required className={input} /></Field>
            <Field label="الاسم بالإنجليزية"><input name="name_en" className={input} dir="ltr" /></Field>
            <Field label="رقم الترخيص"><input name="license_no" className={input} /></Field>
            <Field label="المناهج (تفصل بفاصلة)"><input name="curricula" className={input} placeholder="مثال: وطني، دولي" /></Field>
          </ActionForm>
        </Card>

        <Card title="المراحل والأقسام">
          <ActionForm action={addStage} submit="إضافة مرحلة" className="grid gap-3 sm:grid-cols-2">
            <Field label="المدرسة">
              <select name="school_id" required className={input}>{schools?.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}</select>
            </Field>
            <Field label="اسم المرحلة"><input name="name_ar" required className={input} /></Field>
            <Field label="القسم"><input name="department" className={input} /></Field>
            <Field label="المسار"><input name="track" className={input} /></Field>
            <Field label="الصفوف (تفصل بفاصلة)"><input name="grades" className={input} /></Field>
          </ActionForm>
        </Card>

        <Card title="الأعوام والدورات التقويمية">
          {cycles?.length ? (
            <ul className="mb-4 space-y-3 text-sm">
              {cycles.map((c) => (
                <li key={c.id} className="rounded-lg border border-line p-3">
                  <div className="flex items-center gap-2 font-medium">
                    {c.name} · {(c.year as { label: string } | null)?.label}
                    {c.is_current && <Badge tone="info">الدورة الحالية</Badge>}
                  </div>
                  <ActionForm action={updateCycle} submit="تحديث" className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="id" value={c.id} />
                    <Field label="إصدار المعايير المعتمد للدورة">
                      <select name="framework_id" defaultValue={c.framework_id ?? ""} className={input}>
                        <option value="">— لم يُحدد —</option>
                        {frameworks?.map((f) => <option key={f.id} value={f.id}>{f.title} ({f.version_label})</option>)}
                      </select>
                    </Field>
                    <Field label="موعد الزيارة الخارجية"><input type="date" name="visit_date" defaultValue={c.visit_date ?? ""} className={input} /></Field>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : null}
          <ActionForm action={addYearAndCycle} submit="إضافة دورة" className="grid gap-3 sm:grid-cols-2">
            <Field label="العام الدراسي"><input name="label" required className={input} placeholder="مثال: 1447-1448" /></Field>
            <Field label="اسم الدورة"><input name="cycle_name" required className={input} /></Field>
            <Field label="بداية العام"><input type="date" name="starts_on" required className={input} /></Field>
            <Field label="نهاية العام"><input type="date" name="ends_on" required className={input} /></Field>
            <Field label="إصدار المعايير">
              <select name="framework_id" className={input}>
                <option value="">— لاحقا —</option>
                {frameworks?.map((f) => <option key={f.id} value={f.id}>{f.title} ({f.version_label})</option>)}
              </select>
            </Field>
            <Field label="موعد الزيارة (إن عُرف)"><input type="date" name="visit_date" className={input} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_current" defaultChecked /> اجعليها الدورة الحالية</label>
          </ActionForm>
        </Card>

        <Card title="المستخدمون والأدوار">
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-1 text-right">المستخدم</th><th className="text-right">الأدوار والنطاق</th></tr></thead>
              <tbody className="divide-y divide-line">
                {profiles?.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 align-top">{p.full_name || "—"}<div className="text-xs text-muted" dir="ltr">{p.email}</div></td>
                    <td className="py-2">
                      <ul className="space-y-1">
                        {roles?.filter((r) => r.user_id === p.id).map((r) => (
                          <li key={r.id} className="flex flex-wrap items-center gap-2">
                            <Badge tone={r.valid_until && Date.parse(r.valid_until) < Date.now() ? "neutral" : "info"}>{ROLE_LABELS[r.role]}</Badge>
                            <span className="text-xs text-muted">{schoolName(r.school_id)}{r.valid_until && ` · حتى ${r.valid_until.slice(0, 10)}`}</span>
                            <form action={removeRole}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-rose-700 underline">سحب</button></form>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="mb-2 text-sm font-semibold">دعوة مستخدم جديد</h3>
          <ActionForm action={inviteUser} submit="إرسال الدعوة" className="grid gap-3 sm:grid-cols-2">
            <Field label="الاسم"><input name="full_name" className={input} /></Field>
            <Field label="البريد"><input name="email" type="email" required className={input} dir="ltr" /></Field>
            <Field label="الدور"><select name="role" required className={input}>{roleOptions}</select></Field>
            <Field label="النطاق"><select name="school_id" className={input}>{schoolOptions}</select></Field>
            <Field label="ينتهي في (للتفويض المؤقت)"><input type="date" name="valid_until" className={input} /></Field>
            <Field label="سبب الإسناد"><input name="reason" className={input} /></Field>
          </ActionForm>
          <h3 className="mb-2 mt-6 text-sm font-semibold">إسناد دور أو تفويض لمستخدم حالي</h3>
          <ActionForm action={addRole} submit="إسناد" className="grid gap-3 sm:grid-cols-2">
            <Field label="المستخدم"><select name="user_id" required className={input}>{profiles?.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></Field>
            <Field label="الدور"><select name="role" required className={input}>{roleOptions}</select></Field>
            <Field label="النطاق"><select name="school_id" className={input}>{schoolOptions}</select></Field>
            <Field label="ينتهي في"><input type="date" name="valid_until" className={input} /></Field>
            <Field label="السبب"><input name="reason" required className={input} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
