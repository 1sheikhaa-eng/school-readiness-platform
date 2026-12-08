"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * مراجعة واعتماد مجموعة شواهد بخطوة واحدة (للمديرة ومسؤولة التقويم).
 * تمر كل خطوة بقواعد الحوكمة في قاعدة البيانات ويُسجَّل كل تغيير في السجل الرقابي.
 */
export async function approveMany(ids: string[]): Promise<{ ok: number; errors: string[] }> {
  const db = await supabaseServer();
  let ok = 0;
  const errors: string[] = [];
  for (const id of ids.slice(0, 300)) {
    const { data: l } = await db.from("evidence_links").select("status").eq("id", id).single();
    if (!l) continue;
    if (["draft", "in_review", "returned"].includes(l.status)) {
      const r = await db.from("evidence_links").update({ status: "reviewed" }).eq("id", id);
      if (r.error) { errors.push(r.error.message); continue; }
    }
    if (l.status !== "approved") {
      const r = await db.from("evidence_links").update({ status: "approved" }).eq("id", id);
      if (r.error) { errors.push(r.error.message); continue; }
    }
    ok++;
  }
  revalidatePath("/review");
  return { ok, errors: [...new Set(errors)] };
}

export async function rejectMany(ids: string[], note: string): Promise<{ ok: number; errors: string[] }> {
  const db = await supabaseServer();
  const { error, count } = await db
    .from("evidence_links")
    .update({ status: "rejected", review_note: note || "غير مناسب لهذا المؤشر" }, { count: "exact" })
    .in("id", ids.slice(0, 300));
  revalidatePath("/review");
  return { ok: count ?? 0, errors: error ? [error.message] : [] };
}

export async function setClass(id: string, classification: string) {
  const db = await supabaseServer();
  const { error } = await db.from("evidence_links").update({ classification }).eq("id", id);
  return error?.message ?? null;
}
