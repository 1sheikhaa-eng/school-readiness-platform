import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, input, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";
import { changePassword } from "./actions";

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="حسابي" subtitle={me.email ?? ""} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="أدواري">
          <ul className="space-y-1">{me.assignments.map((a, i) => <li key={i}><Badge tone="info">{ROLE_LABELS[a.role]}</Badge> {a.valid_until && <span className="text-xs text-muted">حتى {a.valid_until.slice(0, 10)}</span>}</li>)}</ul>
        </Card>
        <Card title="تعيين كلمة المرور">
          <ActionForm action={changePassword} submit="حفظ" className="space-y-3">
            <Field label="كلمة المرور الجديدة (12 حرفا على الأقل)"><input type="password" name="password" required minLength={12} autoComplete="new-password" className={input} dir="ltr" /></Field>
            <Field label="تأكيد كلمة المرور"><input type="password" name="confirm" required autoComplete="new-password" className={input} dir="ltr" /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
