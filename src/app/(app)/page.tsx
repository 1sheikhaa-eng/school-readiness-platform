import { redirect } from "next/navigation";
import { hasAnyScope, REVIEWERS, requireUser } from "@/lib/auth";
import { Card, Notice, PageHeader } from "@/components/ui";

/** الصفحة الرئيسة تختلف بحسب الصلاحية */
export default async function Home() {
  const user = await requireUser();
  if (hasAnyScope(user, [...REVIEWERS, "advisor"])) redirect("/dashboard");
  if (hasAnyScope(user, ["team_member", "teacher"])) redirect("/tasks?mine=1");
  if (hasAnyScope(user, ["tech_admin"])) redirect("/drive");
  if (hasAnyScope(user, ["external_evaluator"])) redirect("/evaluator");
  return (
    <>
      <PageHeader title="مرحبا" />
      <Card>
        {hasAnyScope(user, ["external_evaluator"]) ? (
          <Notice>بوابة المقيّم الخارجي ضمن المرحلة الثالثة ولم تُفعَّل بعد. لا تُعرض أي بيانات داخلية لهذا الدور.</Notice>
        ) : (
          <Notice tone="warn">لم يُسند لحسابك أي دور بعد. تواصلي مع مسؤولة التقويم لإسناد الصلاحيات.</Notice>
        )}
      </Card>
    </>
  );
}
