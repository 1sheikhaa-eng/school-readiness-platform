"use server";
import { checkSubmission, type CheckResult } from "@/lib/action/strict";
import { FORM_TEMPLATES } from "@/lib/action/forms";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type SubmitState = { done?: boolean; error?: string; check?: CheckResult; values?: Record<string, string> } | null;

/**
 * إرسال النموذج من الرابط السري (دون حساب). يُفحص بصرامة، ولا يتغير إلا صف النموذج نفسه.
 */
export async function submitForm(token: string, _: SubmitState, f: FormData): Promise<SubmitState> {
  const db = supabaseAdmin();
  const { data: item } = await db.from("action_items").select("id, school_id, template_key, status, attempts, guidance").eq("token", token).maybeSingle();
  if (!item) return { error: "الرابط غير صحيح أو انتهى" };
  if (["accepted", "cancelled", "submitted"].includes(item.status)) return { error: "هذا النموذج أُرسل أو أُغلق ولا يقبل تعديلا الآن" };
  const t = FORM_TEMPLATES[item.template_key];
  if (!t) return { error: "نموذج غير معروف" };

  const values: Record<string, string> = {};
  for (const field of t.fields) {
    if (field.readonlyFromGuidance) { if (item.guidance) values[field.key] = item.guidance; continue; }
    values[field.key] = String(f.get(field.key) ?? "").trim().slice(0, 4000);
  }

  const [{ data: others }, { data: cycle }] = await Promise.all([
    db.from("action_items").select("responses").eq("school_id", item.school_id).neq("id", item.id).in("status", ["submitted", "accepted", "returned"]),
    db.from("evaluation_cycles").select("academic_years(starts_on)").eq("is_current", true).maybeSingle(),
  ]);
  const otherTexts: string[] = [];
  const usedLinks: string[] = [];
  for (const o of others ?? []) {
    for (const [k, v] of Object.entries((o.responses ?? {}) as Record<string, string>)) {
      if (k === "evidence_link") usedLinks.push(v);
      else if (typeof v === "string" && v.length >= 30 && k !== "practice") otherTexts.push(v);
    }
  }
  const yearStart = (cycle?.academic_years as unknown as { starts_on: string } | null)?.starts_on ?? "2000-01-01";
  const now = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); // توقيت السعودية
  const check = checkSubmission(t, values, { yearStart, today: now, others: otherTexts, usedLinks });

  const { error } = await db.from("action_items").update({
    responses: values, check_result: check, attempts: (item.attempts ?? 0) + 1, updated_at: new Date().toISOString(),
    ...(check.ok ? { status: "submitted", submitted_at: new Date().toISOString() } : { status: item.status === "returned" ? "returned" : "opened" }),
  }).eq("id", item.id);
  if (error) return { error: "تعذر الحفظ، حاولي مرة أخرى", values };
  return check.ok ? { done: true } : { check, values };
}
