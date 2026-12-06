import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aggregate, type ScoredIndicator } from "../scoring/aggregate";
import { scoreIndicator } from "../scoring/indicator";
import { DEFAULT_SCORING_CONFIG } from "../scoring/config";
import type { AssessmentInput, EvidenceInput, ScoringConfig } from "../scoring/types";

export interface NodeRow {
  id: string;
  parent_id: string | null;
  level: "domain" | "standard" | "indicator";
  official_code: string | null;
  official_text: string;
  is_critical: boolean;
  sort_order: number;
  provenance: string;
}

export const nodeLabel = (n: Pick<NodeRow, "official_code" | "official_text">) =>
  `${n.official_code ? n.official_code + " — " : ""}${n.official_text.length > 90 ? n.official_text.slice(0, 90) + "…" : n.official_text}`;

export async function activeScoringConfig(db: SupabaseClient): Promise<ScoringConfig> {
  const { data } = await db.from("scoring_configs").select("config").eq("is_active", true).maybeSingle();
  return data?.config ? { ...DEFAULT_SCORING_CONFIG, ...(data.config as Partial<ScoringConfig>) } : DEFAULT_SCORING_CONFIG;
}

export function toEvidenceInput(e: Record<string, unknown>): EvidenceInput {
  const v = e.version as { extraction_confidence: number | null } | null;
  return {
    id: e.id as string,
    documentId: e.document_id as string,
    classification: e.classification as EvidenceInput["classification"],
    status: e.status as EvidenceInput["status"],
    needsRereview: e.needs_rereview as boolean,
    requirementIds: (e.requirement_ids as string[]) ?? [],
    quality: {
      authenticity: e.q_authenticity as number | null,
      relevance: e.q_relevance as number | null,
      completeness: e.q_completeness as number | null,
      recency: e.q_recency as number | null,
      coverage: e.q_coverage as number | null,
      content: e.q_content as number | null,
      source_clarity: e.q_source_clarity as number | null,
      implementation: e.q_implementation as number | null,
      impact: e.q_impact as number | null,
      consistency: e.q_consistency as number | null,
    },
    extractionConfidence: v?.extraction_confidence ?? null,
    sourceKind: "document",
  };
}

export function toAssessmentInput(a: Record<string, unknown> | undefined, isCritical: boolean, openCriticalGaps: number): AssessmentInput {
  return {
    state: (a?.state as AssessmentInput["state"]) ?? "not_evaluated",
    practiceLevel: (a?.practice_level as number | null) ?? null,
    impactApplicable: (a?.impact_applicable as boolean | undefined) ?? true,
    impactLevel: (a?.impact_level as number | null) ?? null,
    isCritical,
    openCriticalGaps,
    contradictionsCount: a?.contradictions && String(a.contradictions).trim() ? 1 : 0,
  };
}

/** يحسب درجات كل مؤشرات الإطار لمدرسة ودورة محددتين */
export async function scoreSchool(db: SupabaseClient, frameworkId: string, schoolId: string, cycleId: string) {
  const cfg = await activeScoringConfig(db);
  const [{ data: nodes }, { data: reqs }, { data: evidence }, { data: assessments }, { data: gaps }] = await Promise.all([
    db.from("standard_nodes").select("id,parent_id,level,official_code,official_text,is_critical,sort_order,provenance").eq("framework_id", frameworkId).order("sort_order"),
    db.from("indicator_requirements").select("id,node_id,internal_weight,node:standard_nodes!inner(framework_id)").eq("node.framework_id", frameworkId),
    db.from("evidence_links").select("*, version:document_versions(extraction_confidence)").eq("school_id", schoolId),
    db.from("assessments").select("*").eq("school_id", schoolId).eq("cycle_id", cycleId).is("stage_id", null),
    db.from("gaps").select("node_id,severity,status").eq("school_id", schoolId).in("status", ["open", "in_progress"]),
  ]);
  const all = (nodes ?? []) as NodeRow[];
  const indicators = all.filter((n) => n.level === "indicator");
  const scored: (ScoredIndicator & { node: NodeRow; assessment?: Record<string, unknown>; evidenceCount: number })[] = indicators.map((n) => {
    const a = (assessments ?? []).find((x) => x.node_id === n.id);
    const critGaps = (gaps ?? []).filter((g) => g.node_id === n.id && g.severity >= 4).length;
    const ev = (evidence ?? []).filter((e) => e.node_id === n.id);
    const r = (reqs ?? []).filter((x) => x.node_id === n.id).map((x) => ({ id: x.id as string, weight: Number(x.internal_weight) }));
    return {
      nodeId: n.id,
      label: nodeLabel(n),
      isCritical: n.is_critical,
      node: n,
      assessment: a,
      evidenceCount: ev.length,
      score: scoreIndicator(toAssessmentInput(a, n.is_critical, critGaps), r, ev.map(toEvidenceInput), cfg),
    };
  });

  // تجميع حسب المعيار والمجال
  const childrenOf = (id: string) => all.filter((n) => n.parent_id === id);
  const groups = all
    .filter((n) => n.level === "domain")
    .map((d) => {
      const stds = childrenOf(d.id).map((s) => {
        const inds = scored.filter((x) => x.node.parent_id === s.id);
        return { node: s, agg: aggregate(inds, cfg), indicators: inds };
      });
      const inds = stds.flatMap((s) => s.indicators);
      return { node: d, agg: aggregate(inds, cfg), standards: stds };
    });
  return { cfg, scored, groups, overall: aggregate(scored, cfg) };
}
