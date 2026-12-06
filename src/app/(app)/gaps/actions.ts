"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

export async function updateGap(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const id = s(f, "id");
  const status = s(f, "status");
  if (status === "verified_closed" && !s(f, "change_reason"))
    return { error: "إغلاق الفجوة يتطلب توثيق نتيجة التحقق من الأثر" };
  if (status === "verified_closed") {
    const { count } = await db.from("tasks").select("id", { count: "exact", head: true }).eq("gap_id", id).not("status", "in", "(done,cancelled)");
    if (count) return { error: `لا تُغلق الفجوة وبها ${count} مهمة غير منجزة بشاهد` };
  }
  const { error } = await db.from("gaps").update({
    status, owner_id: s(f, "owner_id"), due_date: s(f, "due_date"), remediation: s(f, "remediation"),
    root_cause_confirmed: s(f, "root_cause_confirmed"), root_cause_hypothesis: s(f, "root_cause_hypothesis"),
    change_reason: s(f, "change_reason"),
  }).eq("id", id);
  revalidatePath(`/gaps/${id}`);
  return error ? { error: error.message } : { ok: "حُدّثت الفجوة" };
}

export async function createTask(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const { error } = await db.from("tasks").insert({
    title: s(f, "title"), description: s(f, "description"), gap_id: s(f, "gap_id"), node_id: s(f, "node_id"),
    school_id: s(f, "school_id"), owner_id: s(f, "owner_id"), due_date: s(f, "due_date"),
    expected_evidence: s(f, "expected_evidence"), created_by: auth.user?.id,
  });
  revalidatePath(`/gaps/${s(f, "gap_id")}`);
  return error ? { error: error.message } : { ok: "أُسندت المهمة" };
}

export async function updateTask(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const status = s(f, "status");
  const evidence = s(f, "evidence_document_id");
  if (status === "done" && !evidence) return { error: "إغلاق المهمة يتطلب اختيار الوثيقة التي تثبت الإنجاز" };
  const { error } = await db.from("tasks").update({
    status, evidence_document_id: evidence, completed_at: status === "done" ? new Date().toISOString() : null,
    change_reason: s(f, "change_reason"),
  }).eq("id", s(f, "id"));
  revalidatePath("/tasks");
  return error ? { error: error.message } : { ok: "حُدّثت المهمة" };
}
