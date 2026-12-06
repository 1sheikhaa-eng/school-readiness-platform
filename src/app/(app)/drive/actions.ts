"use server";
import { revalidatePath } from "next/cache";
import { getCurrentUser, hasRole, MANAGERS } from "@/lib/auth";
import { parseFolderId } from "@/lib/drive/google";
import { processPending, syncRoot } from "@/lib/drive/sync";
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
