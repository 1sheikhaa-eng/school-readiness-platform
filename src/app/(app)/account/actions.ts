"use server";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
export async function changePassword(_: Result, f: FormData): Promise<Result> {
  const p = String(f.get("password") ?? "");
  if (p.length < 12) return { error: "كلمة المرور يجب ألا تقل عن 12 حرفا" };
  if (p !== String(f.get("confirm") ?? "")) return { error: "كلمتا المرور غير متطابقتين" };
  const db = await supabaseServer();
  const { error } = await db.auth.updateUser({ password: p });
  return error ? { error: error.message } : { ok: "حُدّثت كلمة المرور" };
}
