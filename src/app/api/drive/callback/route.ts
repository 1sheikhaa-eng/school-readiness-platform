import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, hasRole, MANAGERS } from "@/lib/auth";
import { encryptSecret } from "@/lib/drive/crypto";
import { googleClientId, oauthClient } from "@/lib/drive/google";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const back = (msg: string) =>
    NextResponse.redirect(
      new URL(`/drive?msg=${encodeURIComponent(msg)}`, req.url),
    );
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"]))
    return new NextResponse("غير مصرح", { status: 403 });
  const state = req.nextUrl.searchParams.get("state");
  if (!state || state !== req.cookies.get("drive_oauth_state")?.value)
    return back("فشل التحقق من طلب الربط، أعيدي المحاولة");
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return back("أُلغي الربط");
  try {
    const client = oauthClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.refresh_token)
      return back(
        "لم يُمنح رمز وصول دائم. ألغي وصول التطبيق من حساب Google ثم أعيدي الربط",
      );
    if (!tokens.scope?.includes("drive.readonly"))
      return back("لم تُمنح صلاحية قراءة Drive");
    let email = "";
    if (tokens.id_token) {
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: googleClientId(),
      });
      email = ticket.getPayload()?.email ?? "";
    }
    // إعادة الربط بالحساب نفسه تجدد الرمز في الربط القائم، فتبقى المجلدات والملفات مرتبطة به
    const admin = supabaseAdmin();
    const { data: existing } = email
      ? await admin.from("drive_connections").select("id").eq("google_email", email).is("revoked_at", null).order("created_at").limit(1).maybeSingle()
      : { data: null };
    const { error } = existing
      ? await admin.from("drive_connections").update({ refresh_token_enc: encryptSecret(tokens.refresh_token), scopes: tokens.scope ?? "" }).eq("id", existing.id)
      : await admin.from("drive_connections").insert({
          owner_id: me.id,
          google_email: email,
          refresh_token_enc: encryptSecret(tokens.refresh_token),
          scopes: tokens.scope ?? "",
        });
    const res = back(
      error
        ? `تعذر حفظ الربط: ${error.message}`
        : existing ? `جُدّد ربط ${email}، وعادت الشواهد والمزامنة للعمل` : `تم ربط ${email} بصلاحية قراءة فقط`,
    );
    res.cookies.delete("drive_oauth_state");
    return res;
  } catch (e) {
    return back(
      `تعذر إكمال الربط: ${e instanceof Error ? e.message : String(e)} — افتحي /setup-check`,
    );
  }
}
