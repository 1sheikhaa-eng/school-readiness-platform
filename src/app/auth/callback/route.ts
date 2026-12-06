import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/** رابط الدعوة واستعادة كلمة المرور من Supabase */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (code) {
    const db = await supabaseServer();
    await db.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(new URL("/account", req.url));
}
