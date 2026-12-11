"use server";
import { revalidatePath } from "next/cache";
import { getCurrentUser, hasRole, MANAGERS } from "@/lib/auth";
import { parseFolderId } from "@/lib/drive/google";
import { processOcr, processPending, syncRoot } from "@/lib/drive/sync";
import { runProposals } from "@/lib/evidence/run";
import { runSocial } from "@/lib/social/import";
import { parseSocialLink } from "@/lib/social/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;

export async function addRoot(_: Result, f: FormData): Promise<Result> {
  const folderId = parseFolderId(String(f.get("folder") ?? ""));
  if (!folderId) return { error: "رابط المجلد غير صحيح" };
  const db = await supabaseServer();
  const { error } = await db.from("drive_roots").insert({
    connection_id: String(f.get("connection_id")),
    folder_id: folderId,
    school_id: String(f.get("school_id") ?? "") || null,
    stage_id: String(f.get("stage_id") ?? "") || null,
  });
  revalidatePath("/drive");
  return error ? { error: error.message } : { ok: "أضيف المجلد. اضغطي «مزامنة الآن» لقراءة محتوياته." };
}

/** مزامنة يدوية: التحقق من الصلاحية ثم التنفيذ بمفتاح الخدمة */
export async function syncNow(_: Result, f: FormData): Promise<Result> {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"])) return { error: "غير مصرح" };
  const db = supabaseAdmin();
  const rootId = String(f.get("root_id") ?? "");
  try {
    let msg = "";
    if (rootId) {
      const s = await syncRoot(db, rootId);
      if (s.error) return { error: s.error };
      msg = `قُرئ ${s.listed} ملفا: ${s.added} جديد، ${s.modified} معدّل، ${s.removed} محذوف، ${s.inaccessible} يتعذر الوصول. `;
    }
    const p = await processPending(db, 12);
    const { count } = await db.from("documents").select("id", { count: "exact", head: true }).eq("status", "pending_extraction");
    revalidatePath("/drive");
    return { ok: `${msg}استُخرج محتوى ${p.length} ملفا. المتبقي: ${count ?? 0}${count ? " (اضغطي «متابعة الاستخراج» أو انتظري المزامنة الدورية)" : ""}` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function revokeConnection(f: FormData) {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"])) return;
  await supabaseAdmin().from("drive_connections").update({ revoked_at: new Date().toISOString() }).eq("id", String(f.get("id")));
  revalidatePath("/drive");
}

async function guard() {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"])) throw new Error("غير مصرح");
  return supabaseAdmin();
}

/** خطوات التشغيل الكامل (يستدعيها زر واحد في الواجهة على التوالي) */
export async function stepSyncRoot(rootId: string): Promise<string> {
  const db = await guard();
  const s = await syncRoot(db, rootId);
  if (s.error) throw new Error(s.error);
  return `قُرئ ${s.listed} ملفا (${s.added} جديد)`;
}

export async function stepExtract(): Promise<{ done: number; remaining: number }> {
  const db = await guard();
  const p = await processPending(db, 15);
  const { count } = await db.from("documents").select("id", { count: "exact", head: true }).eq("status", "pending_extraction");
  return { done: p.length, remaining: count ?? 0 };
}

export async function stepPropose(perIndicator: number): Promise<string> {
  const db = await guard();
  const r = await runProposals(db, Math.min(10, Math.max(2, perIndicator || 5)));
  const { data: schools } = await db.from("schools").select("id, name_ar");
  const per = r.perSchool
    .map((p) => `${schools?.find((s) => s.id === p.schoolId)?.name_ar ?? ""}: ${p.links} شاهدا على ${p.indicators} مؤشرا`)
    .join(" · ");
  revalidatePath("/evidence");
  revalidatePath("/indicators");
  return `حُلل ${r.documents} ملفا، واقتُرح ${r.proposals} شاهدا من ${r.teachers} معلمة. ${per}`;
}

export async function stepOcr(): Promise<{ done: number; remaining: number }> {
  const db = await guard();
  return processOcr(db, 200_000);
}

export async function stepSocial(): Promise<{ log: string[]; remaining: number }> {
  const db = await guard();
  return runSocial(db, 200_000);
}

/** إضافة قناة تلجرام عامة أو ملف محادثة واتساب مصدَّر إلى Drive */
export async function addSocial(_: Result, f: FormData): Promise<Result> {
  const db = await guard();
  const link = parseSocialLink(String(f.get("link") ?? ""));
  if (!link) return { error: "الرابط غير معروف: ألصقي رابط قناة تلجرام (t.me/…) أو رابط ملف المحادثة المضغوط في Drive" };
  const rootId = String(f.get("root_id") ?? "");
  const { error } = await db.from("social_sources").upsert({ root_id: rootId, kind: link.kind, ref: link.ref, status: "pending" }, { onConflict: "kind,ref" });
  if (error) return { error: error.message.includes("social_sources") ? "شغّلي ملف «تحديث-قاعدة-البيانات-5.sql» أولا" : error.message };
  revalidatePath("/drive");
  return { ok: "أُضيف. اضغطي «تحميل الشواهد واقتراح الربط» لاستيراده." };
}
