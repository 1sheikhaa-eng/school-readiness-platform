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
  } catch (err) {
    const expired = /invalid_grant|invalid_token|unauthorized_client/i.test(String((err as { message?: string })?.message ?? err));
    console.error("evidence file fetch failed", docId, expired ? "token expired" : err);
    return fileUnavailable(doc.name as string, (doc.web_view_link as string | null) ?? null, expired, !hasAnyScope(me, ["external_evaluator"]));
  }
}

/** صفحة واضحة بدل الصفحة البيضاء حين يتعذر جلب الملف */
function fileUnavailable(name: string, link: string | null, expired: boolean, internal: boolean) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const why = expired
    ? internal
      ? "انتهت صلاحية ربط المنصة بـ Google Drive، فلا تستطيع المنصة جلب الملفات. أعيدي الربط من صفحة «ربط Google Drive» في المنصة، وتعود كل الروابط للعمل."
      : "الملف غير متاح مؤقتا، وأُبلغت إدارة المدرسة. حاول بعد قليل."
    : "تعذر جلب الملف من Google Drive الآن. حاولي بعد قليل.";
  const btn = link && /^https:\/\/(drive|docs)\.google\.com\//.test(link) ? `<a href="${esc(link)}" style="display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#0f5c4d;color:#fff;text-decoration:none">فتح الملف في Google Drive مباشرة</a>` : "";
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}</title></head>
<body style="font-family:system-ui,'Segoe UI',Tahoma,sans-serif;background:#f6f8f7;margin:0;display:grid;place-items:center;min-height:100vh">
<main style="max-width:520px;margin:24px;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:28px;text-align:center">
<img src="/logo.png" alt="" style="width:140px;height:auto"><h1 style="font-size:18px;color:#0f3d34">${esc(name)}</h1>
<p style="line-height:1.9;color:#374151">${why}</p>${btn}</main></body></html>`;
  return new NextResponse(html, { status: expired ? 503 : 502, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
}
