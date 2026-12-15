"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { FORM_TEMPLATES } from "@/lib/action/forms";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** إسناد نموذج لمنسوبة محددة؛ يولد رابطا سريا تفتحه دون حساب */
export async function assignForm(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const key = s(f, "template_key") ?? "";
  const t = FORM_TEMPLATES[key];
  if (!t) return { error: "نموذج غير معروف" };
  const name = s(f, "assignee_name");
  if (!name || name.split(/\s+/).length < 2) return { error: "اكتبي اسم المكلفة الثنائي على الأقل" };
  const due = s(f, "due_on");
  if (due && due < new Date().toISOString().slice(0, 10)) return { error: "موعد التسليم في الماضي" };
  const codes = (s(f, "codes") ?? "").split(",").map((c) => c.trim()).filter(Boolean);
  const { error } = await db.from("action_items").insert({
    school_id: s(f, "school_id"), node_codes: codes, template_key: key,
    title: s(f, "title") ?? t.defaultTitle, guidance: s(f, "guidance"),
    assignee_name: name, assignee_title: s(f, "assignee_title"), assignee_phone: s(f, "assignee_phone"),
    due_on: due, token: randomBytes(18).toString("base64url"), created_by: auth.user?.id,
  });
  revalidatePath("/action");
  revalidatePath("/action/tracking");
  if (error) return { error: /action_items/.test(error.message) ? "شغّلي تحديث قاعدة البيانات 7 أولا" : error.message };
  return { ok: `أُسند إلى ${name}. انسخي الرابط من صفحة «المتابعة» وأرسليه لها.` };
}

/** قبول النموذج أو إعادته بملاحظة أو إلغاؤه */
export async function reviewItem(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const decision = s(f, "decision");
  const note = s(f, "review_note");
  const id = s(f, "id");
  const { data: item } = await db.from("action_items").select("status").eq("id", id).maybeSingle();
  if (!item) return { error: "غير موجود" };
  if (decision === "accepted" && item.status !== "submitted") return { error: "لا يُقبل إلا نموذج مُرسل اجتاز الفحص" };
  if (decision === "returned" && (!note || note.length < 10)) return { error: "اكتبي سبب الإعادة بوضوح (10 أحرف على الأقل) لتعرف المكلفة ما تصلحه" };
  if (!["accepted", "returned", "cancelled"].includes(decision ?? "")) return { error: "قرار غير صحيح" };
  const { error } = await db.from("action_items").update({
    status: decision, review_note: note, reviewed_by: auth.user?.id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", id);
  revalidatePath("/action/tracking");
  revalidatePath("/action");
  return error ? { error: error.message } : { ok: decision === "accepted" ? "قُبل" : decision === "returned" ? "أُعيد للمكلفة مع الملاحظة" : "أُلغي" };
}
