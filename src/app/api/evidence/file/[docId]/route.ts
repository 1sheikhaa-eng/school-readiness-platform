import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { getCurrentUser, hasAnyScope } from "@/lib/auth";
import { driveForRefreshToken } from "@/lib/drive/google";
import { fetchDocBytes } from "@/lib/social/bytes";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

/**
 * عرض ملف الشاهد من Drive عبر المنصة (قراءة فقط) دون جعل المجلدات عامة.
 * الداخليون: حسب صلاحية المدرسة. المقيّم الخارجي: الشواهد المعتمدة لمدرسته فقط.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ docId: string }> }) {
  const { docId } = await params;
  const me = await getCurrentUser();
  if (!me) return new NextResponse("غير مصرح", { status: 401 });

  const db = await supabaseServer();
  const { data: visible } = await db.from("documents").select("id").eq("id", docId).maybeSingle();
  const admin = supabaseAdmin();
  if (!visible) {
    const evalSchools = me.assignments.filter((a) => a.role === "external_evaluator").map((a) => a.school_id);
    if (!hasAnyScope(me, ["external_evaluator"])) return new NextResponse("غير مصرح", { status: 403 });
    let q = admin.from("evidence_links").select("id", { count: "exact", head: true }).eq("document_id", docId).eq("status", "approved");
    if (!evalSchools.includes(null)) q = q.in("school_id", evalSchools as string[]);
    const { count } = await q;
    if (!count) return new NextResponse("غير مصرح", { status: 403 });
  }

  const { data: doc } = await admin
    .from("documents")
    .select("drive_file_id, name, mime_type, web_view_link, root:drive_roots(connection:drive_connections(refresh_token_enc, revoked_at))")
    .eq("id", docId)
    .single();
  if (!doc) return new NextResponse("غير موجود", { status: 404 });
  const conn = (doc.root as unknown as { connection: { refresh_token_enc: string; revoked_at: string | null } }).connection;
  if (conn.revoked_at) return new NextResponse("أُلغي ربط Drive", { status: 410 });
  const drive = driveForRefreshToken(conn.refresh_token_enc);
  const mime = doc.mime_type as string;
  const thumb = req.nextUrl.searchParams.get("thumb") === "1";

  try {
    const isGoogle = mime.startsWith("application/vnd.google-apps.");
    if (thumb && !mime.startsWith("image/")) return new NextResponse(null, { status: 204 });
    // منشور تلجرام نصي: يُفتح المنشور نفسه
    const fid = doc.drive_file_id as string;
    if (fid.startsWith("tg:") && !mime.startsWith("image/")) return NextResponse.redirect(doc.web_view_link as string);
    if (fid.startsWith("wa:") && mime === "text/plain") {
      const { data: v } = await admin.from("documents").select("version:document_versions!documents_current_version_fk(page_texts)").eq("id", docId).single();
      const text = ((v?.version as unknown as { page_texts: string[] } | null)?.page_texts ?? []).join("\n");
      return new NextResponse(text, { headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" } });
    }
    let body = await fetchDocBytes(drive, fid, mime);
    let type = isGoogle ? "application/pdf" : mime;
    if (thumb && mime.startsWith("image/")) {
      body = await sharp(body, { failOn: "none" }).rotate().resize({ width: 360, height: 360, fit: "inside" }).jpeg({ quality: 70 }).toBuffer();
      type = "image/jpeg";
    }
    return new NextResponse(new Uint8Array(body), {
      headers: {
        "content-type": type,
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.name as string)}`,
        "cache-control": "private, max-age=600",
        "x-robots-tag": "noindex",
      },
    });
  } catch {
    return new NextResponse("تعذر جلب الملف من Drive", { status: 502 });
  }
}
