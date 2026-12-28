import "server-only";
import { hasAnyScope, type CurrentUser } from "@/lib/auth";
import { driveForRefreshToken } from "@/lib/drive/google";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export type ViewDoc = { id: string; drive_file_id: string; name: string; mime_type: string; web_view_link: string | null; refresh: string };

/**
 * هل يحق للمستخدم استعراض الوثيقة؟ الداخليون حسب صلاحية المدرسة،
 * والمقيّم الخارجي الشواهد المعتمدة لمدرسته فقط، أو سجل الملف الإداري غير السري.
 */
export async function loadViewDoc(me: CurrentUser, docId: string): Promise<{ doc: ViewDoc } | { status: number; error: string }> {
  const db = await supabaseServer();
  const { data: visible } = await db.from("documents").select("id").eq("id", docId).maybeSingle();
  const admin = supabaseAdmin();
  if (!visible) {
    if (!hasAnyScope(me, ["external_evaluator"])) return { status: 403, error: "غير مصرح" };
    const evalSchools = me.assignments.filter((a) => a.role === "external_evaluator").map((a) => a.school_id);
    let q = admin.from("evidence_links").select("id", { count: "exact", head: true }).eq("document_id", docId).eq("status", "approved");
    if (!evalSchools.includes(null)) q = q.in("school_id", evalSchools as string[]);
    let { count } = await q;
    if (!count) {
      let r = admin.from("admin_records").select("id", { count: "exact", head: true }).eq("document_id", docId).neq("status", "confidential");
      if (!evalSchools.includes(null)) r = r.in("school_id", evalSchools as string[]);
      ({ count } = await r);
    }
    if (!count) return { status: 403, error: "غير مصرح" };
  }
  const { data: doc } = await admin
    .from("documents")
    .select("id, drive_file_id, name, mime_type, web_view_link, root:drive_roots(connection:drive_connections(refresh_token_enc, revoked_at))")
    .eq("id", docId)
    .maybeSingle();
  if (!doc) return { status: 404, error: "غير موجود" };
  const conn = (doc.root as unknown as { connection: { refresh_token_enc: string; revoked_at: string | null } }).connection;
  if (conn.revoked_at) return { status: 410, error: "أُلغي ربط Drive" };
  return { doc: { id: doc.id, drive_file_id: doc.drive_file_id, name: doc.name, mime_type: doc.mime_type, web_view_link: doc.web_view_link, refresh: conn.refresh_token_enc } };
}

export const driveFor = (d: ViewDoc) => driveForRefreshToken(d.refresh);
