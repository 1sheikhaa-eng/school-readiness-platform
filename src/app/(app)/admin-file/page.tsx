import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Badge, btnGhost, Card, Field, input, Notice, PageHeader, SchoolPicker, type Tone } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { normalizeText, tokens } from "@/lib/text/normalize";
import { addMeeting, addMembers, removeMember, saveCommittee, setDecision, updateRecord } from "./actions";

export const maxDuration = 60;

const STATUS: Record<string, [string, Tone]> = {
  not_checked: ["لم يُجرد", "neutral"],
  present: ["موجود", "good"],
  needs_update: ["يحتاج تحديث", "warn"],
  missing: ["ناقص", "bad"],
  conditional: ["مشروط", "neutral"],
  confidential: ["سري", "neutral"],
};
const ROLE: Record<string, string> = { chair: "الرئيسة", secretary: "المقررة", member: "عضوة" };
const GENERIC = new Set(["ملف", "سجل", "نظام", "بيانات", "من", "مع", "عينه", "للمتعلمين", "متابعه"].map(normalizeText));

type Doc = { id: string; name: string; folder_path: string | null };
function matchDocs(title: string, docs: Doc[], hay: Map<string, string>) {
  const keys = [...new Set(tokens(title).filter((t) => !GENERIC.has(t) && t.length > 2))].sort((a, b) => b.length - a.length).slice(0, 2);
  if (!keys.length) return [];
  return docs.filter((d) => keys.every((k) => hay.get(d.id)!.includes(k)));
}

export default async function AdminFilePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const sp = await searchParams;
  const tab = sp.tab === "records" ? "records" : "committees";
  const { db, schools } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!school) return <Notice tone="warn">لا توجد مدرسة.</Notice>;

  const [{ data: records }, { data: committees }, docsAll] = await Promise.all([
    db.from("admin_records").select("*").eq("school_id", school.id).order("sort_order"),
    db.from("committees").select("*, members:committee_members(*), meetings:committee_meetings(*, decisions:meeting_decisions(*))").eq("school_id", school.id).order("name"),
    (async () => {
      const out: Doc[] = [];
      for (let from = 0; ; from += 1000) {
        const { data } = await db.from("documents").select("id, name, folder_path").or(`school_id.eq.${school.id},school_id.is.null`).not("status", "in", "(deleted,inaccessible)").range(from, from + 999);
        out.push(...((data ?? []) as Doc[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    })(),
  ]);
  if (records === null) return <Notice tone="warn">جداول الملف الإداري غير موجودة بعد: شغّلي ملف «تحديث-قاعدة-البيانات-2.sql» في Supabase.</Notice>;
  const hay = new Map(docsAll.map((d) => [d.id, normalizeText(`${d.folder_path ?? ""} ${d.name}`)]));

  const counts = (records ?? []).reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
  const folders = [...new Map((records ?? []).map((r) => [r.folder_no, r.folder_title])).entries()];

  return (
    <>
      <PageHeader
        title="الملف الإداري"
        subtitle="اللجان والمجالس وأعضاؤها واجتماعاتها وقراراتها وخططها، وسجلات المدرسة الخمسون وفق دليل ملفات المدرسة. يظهر للمقيّم الخارجي ما عدا السري."
        actions={<SchoolPicker schools={schools} current={school.id} basePath="/admin-file" extra={{ tab }} />}
      />
      <div className="mb-4 flex gap-2">
        {[["committees", "اللجان والمجالس"], ["records", "سجلات المدرسة (50)"]].map(([k, l]) => (
          <Link key={k} href={{ pathname: "/admin-file", query: { tab: k, school: school.id } }} className={`rounded-full border px-4 py-1.5 text-sm ${k === tab ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-white"}`}>{l}</Link>
        ))}
      </div>

      {tab === "records" ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {Object.entries(STATUS).map(([k, [l, t]]) => <Badge key={k} tone={t}>{l}: <span className="num">{counts[k] ?? 0}</span></Badge>)}
          </div>
          {folders.map(([no, title]) => (
            <Card key={no} title={`المجلد ${no}: ${title}`} className="mb-4">
              <ul className="divide-y divide-line">
                {(records ?? []).filter((r) => r.folder_no === no).map((r) => {
                  const m = matchDocs(r.title, docsAll, hay);
                  return (
                    <li key={r.id} className="py-3">
                      <details>
                        <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                          <span className="font-medium">{r.title}</span>
                          <Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge>
                          {r.owner_name && <span className="text-xs text-muted">المالكة: {r.owner_name}</span>}
                          {m.length > 0 && <Badge tone="good">في Drive: {m.length} ملف مطابق</Badge>}
                        </summary>
                        <div className="mt-2 grid gap-3 text-sm lg:grid-cols-2">
                          <div className="space-y-1 text-xs text-slate-600">
                            <div><b>المالكة المقترحة:</b> {r.owner_suggested}</div>
                            <div><b>المكونات:</b> {r.components}</div>
                            <div><b>ما يُنتقى للتقويم:</b> {r.for_evaluation}</div>
                            {m.length > 0 && (
                              <div className="mt-2"><b>ملفات مطابقة من Drive:</b>
                                <ul className="mt-1 list-disc pr-5">{m.slice(0, 6).map((d) => <li key={d.id}><a className="text-brand-700 underline" target="_blank" rel="noreferrer" href={`/api/evidence/file/${d.id}`}>{d.name}</a> <span className="text-muted">{d.folder_path}</span></li>)}</ul>
                              </div>
                            )}
                          </div>
                          <ActionForm action={updateRecord} submit="حفظ" className="grid grid-cols-2 gap-2">
                            <input type="hidden" name="id" value={r.id} />
                            <Field label="الحالة"><select name="status" defaultValue={r.status} className={input}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                            <Field label="المالكة الفعلية"><input name="owner_name" defaultValue={r.owner_name ?? ""} className={input} /></Field>
                            <Field label="رابط الحفظ"><input name="location_ref" defaultValue={r.location_ref ?? ""} className={input} dir="ltr" /></Field>
                            <Field label="ملف من Drive"><select name="document_id" defaultValue={r.document_id ?? ""} className={input}><option value="">—</option>{m.slice(0, 30).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
                            <Field label="آخر تحديث"><input type="date" name="last_updated" defaultValue={r.last_updated ?? ""} className={input} /></Field>
                            <Field label="إجراء مطلوب"><input name="action_needed" defaultValue={r.action_needed ?? ""} className={input} /></Field>
                          </ActionForm>
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {(committees ?? []).map((c) => {
              const members = [...(c.members ?? [])].sort((a: { member_role: string; sort_order: number }, b: { member_role: string; sort_order: number }) => ["chair", "secretary", "member"].indexOf(a.member_role) - ["chair", "secretary", "member"].indexOf(b.member_role) || a.sort_order - b.sort_order);
              const meetings = [...(c.meetings ?? [])].sort((a: { held_on: string | null }, b: { held_on: string | null }) => (b.held_on ?? "").localeCompare(a.held_on ?? ""));
              const decisions = meetings.flatMap((m: { decisions: { status: string }[] }) => m.decisions ?? []);
              const open = decisions.filter((d: { status: string }) => d.status !== "done").length;
              const m = matchDocs(c.name.replace(/^(لجنة|مجلس)\s*/, ""), docsAll, hay);
              return (
                <Card key={c.id} title={<span>{c.kind === "council" ? "🏛️" : "👥"} {c.name}</span>} aside={<span className="text-xs text-muted">{members.length} عضوة · {meetings.length} اجتماع · {open} قرار مفتوح</span>}>
                  <p className="text-sm text-slate-600">{c.purpose}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {c.chair_title && <Badge>الرئيسة: {c.chair_title}</Badge>}
                    {c.secretary_title && <Badge>المقررة: {c.secretary_title}</Badge>}
                    {c.related_codes?.length ? <Badge tone="good">مؤشرات: {c.related_codes.join("، ")}</Badge> : null}
                    {c.formation_ref ? <a className="text-brand-700 underline" href={c.formation_ref} target="_blank" rel="noreferrer">قرار التشكيل</a> : <Badge tone="warn">قرار التشكيل غير مرفق</Badge>}
                    {c.plan_ref ? <a className="text-brand-700 underline" href={c.plan_ref} target="_blank" rel="noreferrer">خطة اللجنة</a> : <Badge tone="warn">الخطة غير مرفقة</Badge>}
                  </div>

                  <h3 className="mt-4 text-sm font-semibold">الأعضاء</h3>
                  {members.length ? (
                    <ul className="mt-1 text-sm">
                      {members.map((x: { id: string; full_name: string; title: string | null; member_role: string }) => (
                        <li key={x.id} className="flex items-center justify-between py-0.5">
                          <span>{x.full_name}{x.title ? <span className="text-muted"> — {x.title}</span> : null} <Badge>{ROLE[x.member_role]}</Badge></span>
                          <form action={removeMember}><input type="hidden" name="id" value={x.id} /><button className="text-xs text-rose-700">حذف</button></form>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-amber-700">لم تُسجل أسماء الأعضاء بعد.</p>}
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-brand-700">+ إضافة أعضاء</summary>
                    <ActionForm action={addMembers} submit="إضافة" className="mt-2 space-y-2">
                      <input type="hidden" name="committee_id" value={c.id} />
                      <textarea name="names" rows={4} className={input} placeholder={"اسم في كل سطر، ويمكن إضافة الصفة بعد شرطة:\nنورة العبدالله - وكيلة الشؤون التعليمية"} />
                      <select name="member_role" className={input}><option value="member">عضوات</option><option value="chair">الرئيسة</option><option value="secretary">المقررة</option></select>
                    </ActionForm>
                  </details>

                  <h3 className="mt-4 text-sm font-semibold">الاجتماعات والقرارات</h3>
                  {meetings.length ? (
                    <ul className="mt-1 space-y-2 text-sm">
                      {meetings.map((mt: { id: string; meeting_no: number | null; held_on: string | null; agenda: string | null; recommendations: string | null; attendees: string[]; minutes_ref: string | null; status: string; decisions: { id: string; decision: string; owner_name: string | null; due_on: string | null; status: string }[] }) => (
                        <li key={mt.id} className="rounded-lg border border-line p-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <b>اجتماع {mt.meeting_no ?? ""}</b>
                            <span className="num text-xs text-muted">{mt.held_on ?? "بلا تاريخ"}</span>
                            <Badge tone={mt.status === "held" ? "good" : "neutral"}>{mt.status === "held" ? "منعقد" : mt.status === "planned" ? "مخطط" : "ملغى"}</Badge>
                            {mt.minutes_ref && <a className="text-xs text-brand-700 underline" href={mt.minutes_ref} target="_blank" rel="noreferrer">المحضر</a>}
                            {mt.attendees?.length ? <span className="text-xs text-muted">الحاضرات: {mt.attendees.length}</span> : null}
                          </div>
                          {mt.agenda && <div className="mt-1 text-xs text-slate-600">جدول الأعمال: {mt.agenda}</div>}
                          {(mt.decisions ?? []).map((d) => (
                            <form key={d.id} action={setDecision} className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <input type="hidden" name="id" value={d.id} />
                              <span>• {d.decision}</span>
                              {d.owner_name && <span className="text-muted">({d.owner_name}{d.due_on ? ` · ${d.due_on}` : ""})</span>}
                              <select name="status" defaultValue={d.status} className="rounded border border-line px-1"><option value="open">مفتوح</option><option value="in_progress">قيد التنفيذ</option><option value="done">منجز</option></select>
                              <button className="text-brand-700 underline">تحديث</button>
                            </form>
                          ))}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-amber-700">لم يُسجل أي اجتماع بعد.</p>}
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-brand-700">+ تسجيل اجتماع</summary>
                    <ActionForm action={addMeeting} submit="حفظ الاجتماع" className="mt-2 grid grid-cols-2 gap-2">
                      <input type="hidden" name="committee_id" value={c.id} />
                      <Field label="رقم الاجتماع"><input name="meeting_no" type="number" className={input} /></Field>
                      <Field label="التاريخ"><input name="held_on" type="date" className={input} /></Field>
                      <Field label="المكان"><input name="place" className={input} /></Field>
                      <Field label="رابط المحضر"><input name="minutes_ref" className={input} dir="ltr" /></Field>
                      <Field label="جدول الأعمال"><textarea name="agenda" rows={2} className={input} /></Field>
                      <Field label="التوصيات"><textarea name="recommendations" rows={2} className={input} /></Field>
                      <Field label="الحاضرات (مفصولة بفاصلة)"><input name="attendees" className={input} /></Field>
                      <Field label="الغائبات"><input name="absentees" className={input} /></Field>
                      <div className="col-span-2"><Field label="القرارات: قرار في كل سطر بصيغة «القرار | المسؤولة | 2026-12-30»"><textarea name="decisions" rows={3} className={input} /></Field></div>
                    </ActionForm>
                  </details>

                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs text-brand-700">تعديل بيانات اللجنة (الخطة، قرار التشكيل، المهام)</summary>
                    <ActionForm action={saveCommittee} submit="حفظ" className="mt-2 grid grid-cols-2 gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="name" value={c.name} />
                      <input type="hidden" name="kind" value={c.kind} />
                      <Field label="رابط قرار التشكيل"><input name="formation_ref" defaultValue={c.formation_ref ?? ""} className={input} dir="ltr" /></Field>
                      <Field label="رابط خطة اللجنة"><input name="plan_ref" defaultValue={c.plan_ref ?? ""} className={input} dir="ltr" /></Field>
                      <Field label="صفة الرئيسة"><input name="chair_title" defaultValue={c.chair_title ?? ""} className={input} /></Field>
                      <Field label="صفة المقررة"><input name="secretary_title" defaultValue={c.secretary_title ?? ""} className={input} /></Field>
                      <div className="col-span-2"><Field label="الهدف"><textarea name="purpose" rows={2} defaultValue={c.purpose ?? ""} className={input} /></Field></div>
                      <div className="col-span-2"><Field label="المهام"><textarea name="duties" rows={3} defaultValue={c.duties ?? ""} className={input} /></Field></div>
                      <div className="col-span-2"><Field label="الخطة الزمنية للاجتماعات"><input name="meetings_plan" defaultValue={c.meetings_plan ?? ""} className={input} /></Field></div>
                    </ActionForm>
                  </details>
                  {m.length > 0 && (
                    <div className="mt-3 text-xs"><b>ملفات في Drive قد تخص اللجنة:</b>
                      <ul className="mt-1 list-disc pr-5">{m.slice(0, 5).map((d) => <li key={d.id}><a className="text-brand-700 underline" target="_blank" rel="noreferrer" href={`/api/evidence/file/${d.id}`}>{d.name}</a></li>)}</ul>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
          <Card title="+ إضافة لجنة أو مجلس" className="mt-4">
            <ActionForm action={saveCommittee} submit="إضافة" className="grid gap-2 md:grid-cols-3" submitClass={btnGhost}>
              <input type="hidden" name="school_id" value={school.id} />
              <Field label="الاسم"><input name="name" required className={input} /></Field>
              <Field label="النوع"><select name="kind" className={input}><option value="committee">لجنة</option><option value="council">مجلس</option><option value="team">فريق</option></select></Field>
              <Field label="الهدف"><input name="purpose" className={input} /></Field>
            </ActionForm>
          </Card>
        </>
      )}
    </>
  );
}
