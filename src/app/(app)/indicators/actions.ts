"use server";
import { revalidatePath } from "next/cache";
import { scoreIndicator } from "@/lib/scoring/indicator";
import { activeScoringConfig, toAssessmentInput, toEvidenceInput } from "@/lib/data/indicators";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const n = (f: FormData, k: string) => (s(f, k) === null ? null : Number(s(f, k)));

async function ensureAssessment(nodeId: string, schoolId: string) {
  const db = await supabaseServer();
  const { data: cycle } = await db.from("evaluation_cycles").select("id").eq("is_current", true).maybeSingle();
  if (!cycle) return { db, error: "لا توجد دورة تقويمية حالية" as string, id: null as string | null };
  const { data: existing } = await db.from("assessments").select("id").eq("node_id", nodeId).eq("school_id", schoolId).eq("cycle_id", cycle.id).is("stage_id", null).maybeSingle();
  if (existing) return { db, error: null, id: existing.id as string };
  const { data, error } = await db.from("assessments").insert({ node_id: nodeId, school_id: schoolId, cycle_id: cycle.id }).select("id").single();
  return { db, error: error?.message ?? null, id: (data?.id as string) ?? null };
}

export async function saveAssessment(_: Result, f: FormData): Promise<Result> {
  const nodeId = s(f, "node_id")!;
  const schoolId = s(f, "school_id")!;
  const { db, error, id } = await ensureAssessment(nodeId, schoolId);
  if (error || !id) return { error: error ?? "تعذر إنشاء التقويم" };
  const state = s(f, "state");
  const practice = n(f, "practice_level");
  const { error: e } = await db
    .from("assessments")
    .update({
      state,
      practice_level: state === "proven_zero" ? 0 : ["estimated"].includes(state ?? "") ? practice : null,
      practice_rationale: s(f, "practice_rationale"),
      impact_applicable: f.get("impact_applicable") === "on",
      impact_level: f.get("impact_applicable") === "on" && state === "estimated" ? n(f, "impact_level") : null,
      impact_rationale: s(f, "impact_rationale"),
      expected_practice: s(f, "expected_practice"),
      verification_questions: s(f, "verification_questions"),
      critical_judgment: s(f, "critical_judgment"),
      contradictions: s(f, "contradictions"),
      change_reason: s(f, "change_reason"),
      status: "in_review",
      last_reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);
  revalidatePath(`/indicators/${nodeId}`);
  return e ? { error: e.message } : { ok: "حُفظ الحكم وأُرسل للاعتماد" };
}

/** اعتماد الحكم مع حفظ لقطة الدرجات المحسوبة لحظة الاعتماد */
export async function approveAssessment(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const id = s(f, "id")!;
  const { data: a } = await db.from("assessments").select("*, node:standard_nodes(is_critical)").eq("id", id).single();
  if (!a) return { error: "غير موجود" };
  const [{ data: reqs }, { data: ev }, { data: gaps }] = await Promise.all([
    db.from("indicator_requirements").select("id, internal_weight").eq("node_id", a.node_id),
    db.from("evidence_links").select("*, version:document_versions(extraction_confidence)").eq("node_id", a.node_id).eq("school_id", a.school_id),
    db.from("gaps").select("id").eq("node_id", a.node_id).eq("school_id", a.school_id).gte("severity", 4).in("status", ["open", "in_progress"]),
  ]);
  const crit = (a.node as { is_critical: boolean }).is_critical;
  const score = scoreIndicator(
    toAssessmentInput(a, crit, gaps?.length ?? 0),
    (reqs ?? []).map((r) => ({ id: r.id, weight: Number(r.internal_weight) })),
    (ev ?? []).map(toEvidenceInput),
    await activeScoringConfig(db),
  );
  const { error } = await db.from("assessments").update({ status: "approved", computed: score, computed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/indicators/${a.node_id}`);
  return error ? { error: error.message } : { ok: "اعتُمد الحكم وحُفظت لقطة الدرجات" };
}

export async function setOwner(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("indicator_owners").upsert({ node_id: s(f, "node_id"), school_id: s(f, "school_id"), user_id: s(f, "user_id") });
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  return error ? { error: error.message } : { ok: "حُددت المسؤولة" };
}

export async function saveInterpretation(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("standard_nodes").update({ operational_interpretation: s(f, "operational_interpretation"), interpretation_provenance: "platform_suggested" }).eq("id", s(f, "node_id"));
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  return error ? { error: error.message } : { ok: "حُفظ التفسير الإجرائي (داخلي)" };
}

export async function createGap(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const { data: cycle } = await db.from("evaluation_cycles").select("id").eq("is_current", true).maybeSingle();
  const { data: a } = await db.from("assessments").select("id").eq("node_id", s(f, "node_id")).eq("school_id", s(f, "school_id")).eq("cycle_id", cycle?.id ?? "").maybeSingle();
  const { error } = await db.from("gaps").insert({
    node_id: s(f, "node_id"),
    school_id: s(f, "school_id"),
    cycle_id: cycle?.id ?? null,
    assessment_id: a?.id ?? null,
    gap_type: s(f, "gap_type"),
    title: s(f, "title"),
    what_is_missing: s(f, "what_is_missing"),
    why_it_matters: s(f, "why_it_matters"),
    root_cause_confirmed: s(f, "root_cause_confirmed"),
    root_cause_hypothesis: s(f, "root_cause_hypothesis"),
    remediation: s(f, "remediation"),
    resources_needed: s(f, "resources_needed"),
    expected_output: s(f, "expected_output"),
    completion_evidence: s(f, "completion_evidence"),
    impact_verification: s(f, "impact_verification"),
    severity: n(f, "severity") ?? 2,
    urgency: n(f, "urgency") ?? 2,
    impact: n(f, "impact") ?? 2,
    owner_id: s(f, "owner_id"),
    due_date: s(f, "due_date"),
    created_by: auth.user?.id,
  });
  revalidatePath(`/indicators/${s(f, "node_id")}`);
  return error ? { error: error.message } : { ok: "سُجلت الفجوة" };
}
