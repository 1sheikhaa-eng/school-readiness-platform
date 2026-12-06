"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { QUALITY_CRITERIA } from "@/lib/scoring/types";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const pages = (v: string | null) =>
  (v ?? "")
    .split(/[,،\s]+/)
    .flatMap((p) => {
      const m = p.match(/^(\d+)-(\d+)$/);
      if (m) return Array.from({ length: Math.min(200, +m[2] - +m[1] + 1) }, (_, i) => +m[1] + i);
      return /^\d+$/.test(p) ? [+p] : [];
    });

export async function linkEvidence(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data: cycle } = await db.from("evaluation_cycles").select("id").eq("is_current", true).maybeSingle();
  const { data, error } = await db
    .from("evidence_links")
    .insert({
      document_id: s(f, "document_id"),
      version_id: s(f, "version_id"),
      node_id: s(f, "node_id"),
      school_id: s(f, "school_id"),
      cycle_id: cycle?.id ?? null,
      pages: pages(s(f, "pages")),
      excerpt: s(f, "excerpt"),
      requirement_ids: f.getAll("requirement_ids").map(String).sort(),
      classification: s(f, "classification") ?? "needs_completion",
      proves: s(f, "proves"),
      does_not_prove: s(f, "does_not_prove"),
      why_selected: s(f, "why_selected"),
    })
    .select("id")
    .single();
  if (error) return { error: error.message.includes("row-level security") ? "لا تملكين صلاحية ربط شواهد لهذه المدرسة" : error.message };
  redirect(`/evidence/link/${data.id}`);
}

export async function updateEvidence(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const patch: Record<string, unknown> = {
    classification: s(f, "classification"),
    pages: pages(s(f, "pages")),
    excerpt: s(f, "excerpt"),
    requirement_ids: f.getAll("requirement_ids").map(String).sort(),
    proves: s(f, "proves"),
    does_not_prove: s(f, "does_not_prove"),
    why_selected: s(f, "why_selected"),
    weaknesses: s(f, "weaknesses"),
    needed_to_complete: s(f, "needed_to_complete"),
    evidence_date: s(f, "evidence_date"),
    change_reason: s(f, "change_reason"),
  };
  for (const c of QUALITY_CRITERIA) {
    const v = s(f, `q_${c}`);
    patch[`q_${c}`] = v === null ? null : Number(v);
  }
  const { error } = await db.from("evidence_links").update(patch).eq("id", s(f, "id"));
  revalidatePath(`/evidence/link/${s(f, "id")}`);
  return error ? { error: error.message } : { ok: "حُفظت بطاقة الشاهد" };
}

/** انتقالات سير العمل: إعداد ← مراجعة ← اعتماد (القواعد الفعلية في قاعدة البيانات) */
export async function transitionEvidence(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const id = s(f, "id");
  const to = s(f, "to");
  const patch: Record<string, unknown> = { status: to, review_note: s(f, "review_note") };
  if (to === "refresh_version") {
    const { data: link } = await db.from("evidence_links").select("document:documents(current_version_id)").eq("id", id).single();
    const v = (link?.document as unknown as { current_version_id: string } | null)?.current_version_id;
    const { error } = await db
      .from("evidence_links")
      .update({ version_id: v, status: "in_review", change_reason: s(f, "review_note") ?? "تحديث إلى أحدث نسخة من الوثيقة" })
      .eq("id", id);
    revalidatePath(`/evidence/link/${id}`);
    return error ? { error: error.message } : { ok: "رُبط الشاهد بالنسخة الجديدة وأعيد للمراجعة" };
  }
  const { error, count } = await db.from("evidence_links").update(patch, { count: "exact" }).eq("id", id);
  revalidatePath(`/evidence/link/${id}`);
  if (error) return { error: error.message };
  if (!count) return { error: "لا تملكين صلاحية هذا الإجراء" };
  return { ok: "تم" };
}

export async function deleteEvidence(f: FormData) {
  const db = await supabaseServer();
  const { data } = await db.from("evidence_links").select("node_id").eq("id", String(f.get("id"))).single();
  await db.from("evidence_links").delete().eq("id", String(f.get("id")));
  redirect(data ? `/indicators/${data.node_id}` : "/evidence");
}
