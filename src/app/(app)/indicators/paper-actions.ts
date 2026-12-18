"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { dbError } from "@/lib/paper/errors";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** تسجيل ملف أو مجلد ورقي شاهدا لمؤشر؛ يبقى بانتظار الاعتماد */
export async function addPaperEvidence(_: Result, f: FormData): Promise<Result> {
  const title = s(f, "title");
  const location = s(f, "location");
  if (!title || !location) return { error: "العنوان ومكان الملف إلزاميان" };
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const { error } = await db.from("paper_evidence").insert({
    school_id: s(f, "school_id"), node_id: s(f, "node_id"), title, location,
    owner_name: s(f, "owner_name"), contents: s(f, "contents"), created_by: auth.user?.id,
  });
  if (error) return { error: dbError(error) };
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  return { ok: "سُجل الشاهد الورقي، وينتظر الاعتماد قبل أن يظهر للمقيّم" };
}

/** اعتماد أو رفض الشاهد الورقي (لقائدة المدرسة ومسؤولة الجودة) */
export async function reviewPaperEvidence(_: Result, f: FormData): Promise<Result> {
  const status = s(f, "status");
  if (!["approved", "rejected", "pending"].includes(status ?? "")) return { error: "قرار غير صحيح" };
  if (status === "rejected" && !s(f, "review_note")) return { error: "اكتبي سبب الرفض" };
  const db = await supabaseServer();
  const { error } = await db.from("paper_evidence").update({ status, review_note: s(f, "review_note") }).eq("id", s(f, "id"));
  if (error) return { error: dbError(error) };
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  revalidatePath("/evaluator");
  return { ok: status === "approved" ? "اعتُمد ويظهر الآن في بوابة المقيّم" : status === "rejected" ? "رُفض الشاهد" : "أعيد للمراجعة" };
}

export async function deletePaperEvidence(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("paper_evidence").delete().eq("id", s(f, "id"));
  if (error) return { error: dbError(error) };
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  revalidatePath("/evaluator");
  return { ok: "حُذف" };
}
