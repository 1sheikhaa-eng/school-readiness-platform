"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { dbError } from "@/lib/paper/errors";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

function fields(f: FormData) {
  const url = s(f, "url");
  return {
    section: s(f, "section"), title: s(f, "title"), url, description: s(f, "description"),
    sort_order: Number(s(f, "sort_order") ?? 0) || 0, show_to_evaluator: f.get("show_to_evaluator") === "on",
  };
}
function check(v: ReturnType<typeof fields>): string | null {
  if (!v.section || !v.title || !v.url) return "القسم والتسمية والرابط إلزامية";
  if (!/^https:\/\/\S+$/.test(v.url)) return "الرابط يجب أن يبدأ بـ https:// وبلا مسافات";
  return null;
}

/** إضافة رابط ملف إنجاز أو نموذج جاهز بأي قسم وتسمية تختارها المسؤولة */
export async function addPortfolioLink(_: Result, f: FormData): Promise<Result> {
  const v = fields(f);
  const bad = check(v);
  if (bad) return { error: bad };
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const { error } = await db.from("portfolio_links").insert({ ...v, school_id: s(f, "school_id"), created_by: auth.user?.id });
  if (error) return { error: dbError(error) };
  revalidatePath("/evaluator");
  return { ok: "أضيف الرابط" };
}

export async function updatePortfolioLink(_: Result, f: FormData): Promise<Result> {
  const v = fields(f);
  const bad = check(v);
  if (bad) return { error: bad };
  const db = await supabaseServer();
  const { error } = await db.from("portfolio_links").update({ ...v, updated_at: new Date().toISOString() }).eq("id", s(f, "id"));
  if (error) return { error: dbError(error) };
  revalidatePath("/evaluator");
  return { ok: "حُفظ التعديل" };
}

export async function deletePortfolioLink(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("portfolio_links").delete().eq("id", s(f, "id"));
  if (error) return { error: dbError(error) };
  revalidatePath("/evaluator");
  return { ok: "حُذف الرابط" };
}
