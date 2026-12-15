import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "../data/fetch-all";
import { SCHOOL_GUIDE } from "../followup/school-guide";
import { normalizeText } from "../text/normalize";
import { analyzeIndicator, type AnalyzeContext, type EvidenceFact, type IndicatorAnalysis } from "./analyze";

export interface ActionItem {
  id: string;
  school_id: string;
  node_codes: string[];
  template_key: string;
  title: string;
  guidance: string | null;
  assignee_name: string;
  assignee_title: string | null;
  assignee_phone: string | null;
  due_on: string | null;
  token: string;
  status: "assigned" | "opened" | "submitted" | "returned" | "accepted" | "cancelled";
  responses: Record<string, string>;
  check_result: { ok: boolean; errors: { field: string; message: string }[] } | null;
  attempts: number;
  opened_at: string | null;
  submitted_at: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface Member { full_name: string; title: string | null; member_role: string }

type LinkRow = {
  id: string; node_id: string; document_id: string; status: string; classification: string; evidence_date: string | null;
  q_authenticity: number | null; q_relevance: number | null; q_completeness: number | null; q_recency: number | null; q_coverage: number | null; q_content: number | null;
  documents: { name: string; mime_type: string; drive_modified_at: string | null; duplicate_of: string | null; current_version_id: string | null } | null;
};

const SCHOOL_STOP = new Set(["متوسطه", "ثانويه", "مدرسه", "مسارات", "بكليه", "الملك", "عبدالعزيز"].map(normalizeText));

export async function loadYear(db: SupabaseClient, cycleId: string) {
  const { data } = await db.from("evaluation_cycles").select("academic_years(label, starts_on, ends_on)").eq("id", cycleId).maybeSingle();
  const y = (data?.academic_years ?? null) as unknown as { label: string; starts_on: string; ends_on: string } | null;
  return y ?? { label: "", starts_on: `${new Date().getUTCFullYear() - 1}-08-20`, ends_on: `${new Date().getUTCFullYear()}-06-30` };
}

export async function loadMembers(db: SupabaseClient, schoolId: string) {
  const { data } = await db.from("committees").select("name, members:committee_members(full_name, title, member_role, sort_order)").eq("school_id", schoolId);
  return (data ?? []).map((c) => ({ name: c.name as string, members: ((c.members ?? []) as (Member & { sort_order: number })[]).sort((a, b) => a.sort_order - b.sort_order) }));
}

export async function loadActionItems(db: SupabaseClient, schoolId: string) {
  const { data, error } = await db.from("action_items").select("*").eq("school_id", schoolId).order("created_at", { ascending: false });
  return { items: (data ?? []) as ActionItem[], missingTable: !!error && /action_items/.test(error.message) };
}

/** يحلل كل مؤشرات الإطار الحالي لمدرسة واحدة */
export async function analyzeSchool(db: SupabaseClient, school: { id: string; name_ar: string }, frameworkId: string, cycleId: string) {
  const [{ data: nodes }, links, year, committees, actions] = await Promise.all([
    db.from("standard_nodes").select("id, official_code, official_text, is_critical, sort_order").eq("framework_id", frameworkId).eq("level", "indicator").order("sort_order"),
    fetchAll<LinkRow>(
      () => db.from("evidence_links").select("id", { count: "exact", head: true }).eq("school_id", school.id).neq("status", "rejected"),
      (a, b) => db.from("evidence_links").select("id, node_id, document_id, status, classification, evidence_date, q_authenticity, q_relevance, q_completeness, q_recency, q_coverage, q_content, documents(name, mime_type, drive_modified_at, duplicate_of, current_version_id)").eq("school_id", school.id).neq("status", "rejected").order("id").range(a, b) as unknown as PromiseLike<{ data: LinkRow[] | null }>,
    ),
    loadYear(db, cycleId),
    loadMembers(db, school.id),
    loadActionItems(db, school.id),
  ]);

  // نصوص الملفات المربوطة (مقتطعة) لفحص الخصوصية وتغطية الممارسات
  const versionIds = [...new Set(links.map((l) => l.documents?.current_version_id).filter((x): x is string => !!x))];
  const texts = new Map<string, { text: string; words: number }>();
  for (let i = 0; i < versionIds.length; i += 80) {
    const { data } = await db.from("document_versions").select("id, search_text, word_count").in("id", versionIds.slice(i, i + 80));
    for (const v of data ?? []) texts.set(v.id as string, { text: String(v.search_text ?? "").slice(0, 15000), words: (v.word_count as number) ?? 0 });
  }

  const staffNames = [...new Set(committees.flatMap((c) => c.members.map((m) => normalizeText(m.full_name))))];
  const startYear = Number(year.starts_on.slice(0, 4));
  const label = year.label.match(/\d{4}/g) ?? [];
  const ctx: AnalyzeContext = {
    schoolWords: normalizeText(school.name_ar).split(" ").filter((w) => w.length > 3 && !SCHOOL_STOP.has(w)).slice(0, 3),
    staffNames,
    yearStart: year.starts_on,
    yearMarkers: [...new Set([...label, String(startYear), String(startYear + 1)])],
  };

  const byNode = new Map<string, EvidenceFact[]>();
  for (const l of links) {
    const d = l.documents;
    const t = d?.current_version_id ? texts.get(d.current_version_id) : undefined;
    const f: EvidenceFact = {
      id: l.id, documentId: l.document_id, docName: d?.name ?? "ملف", status: l.status, classification: l.classification,
      quality: [l.q_authenticity, l.q_relevance, l.q_completeness, l.q_recency, l.q_coverage, l.q_content],
      evidenceDate: l.evidence_date, docDate: d?.drive_modified_at?.slice(0, 10) ?? null, duplicate: !!d?.duplicate_of,
      wordCount: t?.words ?? 0, isImage: /^image\//.test(d?.mime_type ?? ""), text: t?.text ?? "",
    };
    byNode.set(l.node_id, [...(byNode.get(l.node_id) ?? []), f]);
  }

  const accepted = actions.items.filter((a) => a.status === "accepted");
  const analyses: (IndicatorAnalysis & { nodeId: string })[] = (nodes ?? [])
    .filter((n) => n.official_code)
    .map((n) => ({
      nodeId: n.id as string,
      ...analyzeIndicator({
        code: n.official_code as string, text: n.official_text as string, isCritical: !!n.is_critical,
        practices: SCHOOL_GUIDE[n.official_code as string]?.practices ?? [],
        evidence: byNode.get(n.id as string) ?? [],
        acceptedForms: accepted.filter((a) => a.node_codes.includes(n.official_code as string)).length,
      }, ctx),
    }));
  return { analyses, year, committees, actions, ctx };
}
