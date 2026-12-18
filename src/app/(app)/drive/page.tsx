import { ActionForm } from "@/components/action-form";
import { Badge, btn, btnGhost, Card, Empty, Field, input, Notice, PageHeader } from "@/components/ui";
import { hasRole, MANAGERS, requireUser } from "@/lib/auth";
import { DOC_STATUS_LABELS } from "@/lib/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { driveForRefreshToken } from "@/lib/drive/google";

/** فحص حي: هل ما زال ربط Google صالحا؟ (رموز تطبيقات Google في وضع الاختبار تنتهي بعد 7 أيام) */
async function connectionHealth(ids: string[]) {
  const out = new Map<string, string | null>();
  if (!ids.length) return out;
  try {
    const { data } = await supabaseAdmin().from("drive_connections").select("id, refresh_token_enc").in("id", ids);
    await Promise.all((data ?? []).map(async (c) => {
      try { await driveForRefreshToken(c.refresh_token_enc).about.get({ fields: "user(emailAddress)" }); out.set(c.id, null); }
      catch (e) { out.set(c.id, /invalid_grant|invalid_token/i.test(String((e as Error)?.message ?? e)) ? "expired" : "error"); }
    }));
  } catch { /* لا يمنع عرض الصفحة */ }
  return out;
}
import { addRoot, addSocial, revokeConnection, syncNow } from "./actions";
import { RunAll } from "./run-all";

export const maxDuration = 300;

export default async function DrivePage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const me = await requireUser();
  if (!hasRole(me, [...MANAGERS, "tech_admin"])) return <Notice tone="warn">هذه الصفحة لمسؤولة التقويم والمسؤول التقني.</Notice>;
  const db = await supabaseServer();
  const [{ data: conns }, { data: roots }, { data: schools }, { data: docs }, { data: socials }] = await Promise.all([
    db.from("drive_connections").select("id, google_email, scopes, created_at, revoked_at").order("created_at", { ascending: false }),
    db.from("drive_roots").select("*").order("created_at"),
    db.from("schools").select("id, name_ar"),
    db.from("documents").select("status"),
    db.from("social_sources").select("id, kind, ref, title, status, status_detail, last_run_at").order("created_at"),
  ]);
  const counts = (docs ?? []).reduce<Record<string, number>>((a, d) => ((a[d.status] = (a[d.status] ?? 0) + 1), a), {});
  const active = (conns ?? []).filter((c) => !c.revoked_at);
  const health = await connectionHealth(active.map((c) => c.id));
  const broken = active.filter((c) => health.get(c.id));
  return (
    <>
      <PageHeader title="ربط مستودعات الشواهد في Google Drive" subtitle="قراءة فقط من المجلدات المعتمدة." />
      {msg && <div className="mb-4"><Notice>{msg}</Notice></div>}
      {broken.length > 0 && (
        <div className="mb-4"><Notice tone="bad">
          انتهى ربط Google Drive{broken.length > 1 ? " لبعض الحسابات" : ""}، ولذلك لا تفتح الشواهد ولا تعمل المزامنة. اضغطي <a href="/api/drive/connect" className="font-semibold underline">«ربط حساب Google»</a> بالحساب نفسه وتعود كل الروابط فورا.
        </Notice></div>
      )}
      <Card title="الشواهد: تشغيل كامل بضغطة واحدة" className="mb-6">
        
        <RunAll roots={(roots ?? []).filter((r) => r.is_active).map((r) => ({ id: r.id, name: r.folder_name ?? r.folder_id }))} />
      </Card>
      <Card title="💬 قنوات التواصل: تلجرام وواتساب" className="mb-6">
        
        {socials?.length ? (
          <ul className="mb-4 divide-y divide-line text-sm">
            {socials.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{s.kind === "telegram" ? "📢 تلجرام" : "💬 واتساب"}: {s.title ?? s.ref}</span>
                <span className="flex items-center gap-2 text-xs text-muted">{s.status_detail}<Badge tone={s.status === "done" ? "good" : s.status === "failed" ? "bad" : "warn"}>{{ pending: "بانتظار الاستيراد", active: "جارٍ", done: "مستورد", failed: "تعذر" }[s.status as string]}</Badge></span>
              </li>
            ))}
          </ul>
        ) : null}
        {roots?.length ? (
          <ActionForm action={addSocial} submit="إضافة">
            <input type="hidden" name="root_id" value={(roots.find((r) => !r.school_id) ?? roots[0]).id} />
            <Field label="رابط قناة تلجرام أو رابط ملف المحادثة المضغوط (zip) في Drive"><input name="link" className={input} dir="ltr" placeholder="https://t.me/… أو https://drive.google.com/file/d/…" required /></Field>
          </ActionForm>
        ) : null}
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="حسابات Google المرتبطة" aside={<a href="/api/drive/connect" className={btn}>ربط حساب Google</a>}>
          {conns?.length ? (
            <ul className="divide-y divide-line text-sm">
              {conns.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2">
                  <span dir="ltr">{c.google_email}</span>
                  {!c.revoked_at && health.get(c.id) && <Badge tone="bad">{health.get(c.id) === "expired" ? "انتهى الربط" : "تعذر الاتصال"}</Badge>}
                  {c.revoked_at ? <Badge>ملغى</Badge> : (
                    <form action={revokeConnection}><input type="hidden" name="id" value={c.id} /><button className="text-xs text-rose-700 underline">إلغاء الربط</button></form>
                  )}
                </li>
              ))}
            </ul>
          ) : <Empty>لا يوجد حساب مرتبط. يُفضل حساب مؤسسي مخصص للشواهد تُشارك معه المجلدات المعتمدة فقط.</Empty>}
        </Card>

        <Card title="حالة الوثائق">
          <div className="flex flex-wrap gap-2">
            {Object.entries(DOC_STATUS_LABELS).map(([k, l]) => (
              <Badge key={k} tone={k === "extracted" ? "good" : ["inaccessible", "extraction_failed"].includes(k) ? "bad" : counts[k] ? "warn" : "neutral"}>
                {l}: <span className="num">{counts[k] ?? 0}</span>
              </Badge>
            ))}
          </div>
          <ActionForm action={syncNow} submit="متابعة الاستخراج للملفات المعلقة" submitClass={btnGhost} className="mt-4"><span /></ActionForm>
        </Card>

        <Card title="المجلدات المعتمدة" className="xl:col-span-2">
          {roots?.length ? (
            <ul className="mb-6 space-y-3">
              {roots.map((r) => {
                const s = r.last_sync_summary as { listed?: number; added?: number; modified?: number; removed?: number; inaccessible?: number; error?: string } | null;
                return (
                  <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-medium">{r.folder_name ?? r.folder_id}</div>
                        <div className="text-xs text-muted">
                          النطاق: {r.school_id ? schools?.find((x) => x.id === r.school_id)?.name_ar : "مستوى المجمع (لا يُعمم على المدارس)"} · آخر مزامنة:{" "}
                          {r.last_synced_at ? new Date(r.last_synced_at).toLocaleString("ar-SA") : "لم تتم"}
                        </div>
                        {s && (s.error ? <div className="mt-1 text-xs text-rose-700">✕ {s.error}</div> : (
                          <div className="mt-1 text-xs text-muted">{s.listed} ملف · {s.added} جديد · {s.modified} معدّل · {s.removed} محذوف · {s.inaccessible} يتعذر الوصول</div>
                        ))}
                      </div>
                      <ActionForm action={syncNow} submit="مزامنة الآن"><input type="hidden" name="root_id" value={r.id} /></ActionForm>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <div className="mb-6"><Empty>لم يُضف أي مجلد بعد.</Empty></div>}
          {active.length > 0 ? (
            <ActionForm action={addRoot} submit="إضافة المجلد" className="grid gap-3 md:grid-cols-3">
              <Field label="رابط المجلد في Drive"><input name="folder" required className={input} dir="ltr" placeholder="https://drive.google.com/drive/folders/..." /></Field>
              <Field label="الحساب"><select name="connection_id" className={input}>{active.map((c) => <option key={c.id} value={c.id}>{c.google_email}</option>)}</select></Field>
              <Field label="يخص مدرسة" hint="شواهد المدرسة لا تُحتسب لغيرها">
                <select name="school_id" className={input}><option value="">مستوى المجمع</option>{schools?.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}</select>
              </Field>
            </ActionForm>
          ) : <Notice tone="warn">اربطي حساب Google أولا لإضافة المجلدات.</Notice>}
        </Card>
      </div>
    </>
  );
}
