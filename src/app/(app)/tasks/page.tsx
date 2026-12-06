import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, input, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { TASK_STATUS_LABELS } from "@/lib/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { updateTask } from "../gaps/actions";

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const mine = sp.mine === "1";
  const db = await supabaseServer();
  let q = db.from("tasks").select("*, owner:profiles!tasks_owner_id_fkey(full_name), gap:gaps(id, title), school:schools(name_ar)").not("status", "in", "(done,cancelled)").order("due_date", { nullsFirst: false });
  if (mine) q = q.eq("owner_id", me.id);
  const { data: tasks } = await q;
  const schoolIds = [...new Set((tasks ?? []).map((t) => t.school_id).filter(Boolean))];
  const { data: docs } = schoolIds.length
    ? await db.from("documents").select("id, name, school_id").in("school_id", schoolIds).eq("status", "extracted").order("drive_modified_at", { ascending: false }).limit(500)
    : { data: [] };
  const today = new Date().toISOString().slice(0, 10);
  const list = (tasks ?? []).filter((t) => sp.filter !== "overdue" || (t.due_date && t.due_date < today));
  return (
    <>
      <PageHeader title={mine ? "مهامي" : "المهام"} subtitle="لا تُغلق مهمة دون وثيقة تثبت الإنجاز. عقد الاجتماع أو إرسال التقرير لا يعد إنجازا بذاته." actions={
        <div className="flex gap-2 text-sm">
          <Link className="underline" href="/tasks?mine=1">مهامي</Link><Link className="underline" href="/tasks">كل المهام</Link><Link className="underline" href="/tasks?filter=overdue">المتأخرة</Link>
        </div>} />
      <Card>
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((t) => (
              <li key={t.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{t.title}</div>
                    <div className="text-xs text-muted">
                      {(t.owner as { full_name: string } | null)?.full_name ?? "بلا مسؤول"} · {(t.school as { name_ar: string } | null)?.name_ar ?? ""} ·{" "}
                      <span className={`num ${t.due_date && t.due_date < today ? "font-semibold text-rose-700" : ""}`}>{t.due_date ?? "بلا موعد"}</span>
                      {t.gap && <> · <Link className="underline" href={`/gaps/${(t.gap as { id: string }).id}`}>{(t.gap as { title: string }).title}</Link></>}
                    </div>
                    {t.expected_evidence && <div className="text-xs">الشاهد المتوقع: {t.expected_evidence}</div>}
                  </div>
                  <Badge tone={t.due_date && t.due_date < today ? "bad" : "warn"}>{TASK_STATUS_LABELS[t.status]}</Badge>
                </div>
                <ActionForm action={updateTask} submit="تحديث" className="mt-2 grid gap-2 md:grid-cols-3">
                  <input type="hidden" name="id" value={t.id} />
                  <select name="status" defaultValue={t.status} className={input} aria-label="الحالة">{Object.entries(TASK_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <select name="evidence_document_id" defaultValue={t.evidence_document_id ?? ""} className={input} aria-label="وثيقة الإنجاز">
                    <option value="">— وثيقة الإنجاز —</option>
                    {docs?.filter((d) => d.school_id === t.school_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <input name="change_reason" placeholder="ملاحظة" className={input} />
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : <Empty>لا توجد مهام مفتوحة.</Empty>}
      </Card>
    </>
  );
}
