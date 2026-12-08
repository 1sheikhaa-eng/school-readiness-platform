import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeText, sha256 } from "../text/normalize";
import { propose, type PDoc, type PIndicator, type PSchool } from "./propose";

export const AUTO_PREFIX = "مبررات الاختيار:";

async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await q(from, from + 499);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  return out;
}

/** يشغل محرك الاقتراح على كل الوثائق ويحفظ النتائج مسودات للمراجعة */
export async function runProposals(db: SupabaseClient, perIndicator = 5) {
  const { data: cycle } = await db.from("evaluation_cycles").select("id, framework_id").eq("is_current", true).maybeSingle();
  let frameworkId = cycle?.framework_id as string | undefined;
  if (!frameworkId) {
    const { data: fw } = await db.from("standards_frameworks").select("id").eq("status", "active").limit(1).maybeSingle();
    frameworkId = fw?.id;
  }
  if (!frameworkId) throw new Error("لا يوجد إطار معايير نشط");

  const { data: schoolRows } = await db.from("schools").select("id, name_ar");
  const schools: PSchool[] = (schoolRows ?? []).map((s) => ({
    id: s.id,
    stage: /متوسط/.test(s.name_ar) ? "middle" : /ثانوي/.test(s.name_ar) ? "secondary" : null,
  }));

  const { data: nodes } = await db.from("standard_nodes").select("id, official_code, official_text").eq("framework_id", frameworkId).eq("level", "indicator");
  const ids = (nodes ?? []).map((n) => n.id);
  const { data: reqs } = ids.length ? await db.from("indicator_requirements").select("id, node_id, description").in("node_id", ids) : { data: [] };
  const indicators: PIndicator[] = (nodes ?? []).map((n) => ({
    id: n.id,
    code: n.official_code ?? "",
    text: n.official_text,
    requirements: (reqs ?? []).filter((r) => r.node_id === n.id).map((r) => ({ id: r.id, text: r.description })),
  }));

  type Row = {
    id: string; name: string; folder_path: string | null; mime_type: string; drive_modified_at: string | null;
    duplicate_of: string | null; current_version_id: string | null; school_id: string | null;
    version: { word_count: number; search_text: string | null } | null;
  };
  const rows = await all<Row>((a, b) =>
    db
      .from("documents")
      .select("id, name, folder_path, mime_type, drive_modified_at, duplicate_of, current_version_id, school_id, version:document_versions!documents_current_version_fk(word_count, search_text)")
      .not("status", "in", "(deleted,inaccessible)")
      .order("id")
      .range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
  );
  const docs: PDoc[] = rows.map((r) => ({
    id: r.id,
    versionId: r.current_version_id,
    rootSchoolId: r.school_id,
    name: r.name,
    path: r.folder_path ?? "",
    mime: r.mime_type,
    text: (r.version?.search_text ?? "").slice(0, 20000),
    wordCount: r.version?.word_count ?? 0,
    modifiedAt: r.drive_modified_at,
    duplicateOf: r.duplicate_of,
    // مجلدات المدارس مقسمة باسم المعلمة؛ المجلدات المشتركة (الخطط والمبنى) ليست كذلك
    teacherFromRoot: !!r.school_id,
  }));

  // الاقتراحات الآلية السابقة التي لم يلمسها أحد تُستبدل بالجديدة
  await db.from("evidence_links").delete().eq("status", "draft").is("prepared_by", null).or(`why_selected.like.${AUTO_PREFIX}*,why_selected.like.اقتراح آلي:*`);
  const kept = await all<{ document_id: string; node_id: string; school_id: string }>((a, b) =>
    db.from("evidence_links").select("document_id, node_id, school_id").order("id").range(a, b) as unknown as PromiseLike<{ data: { document_id: string; node_id: string; school_id: string }[] | null; error: { message: string } | null }>,
  );
  const existing = new Set(kept.map((k) => `${k.document_id}|${k.node_id}|${k.school_id}`));

  const proposals = propose(docs, indicators, schools, { perIndicator, existing });

  // الصور والملفات بلا نص: نسخة وصفية (الاسم والمسار) ليرتبط الشاهد بنسخة محددة
  const byId = new Map(docs.map((d) => [d.id, d]));
  const needVersion = [...new Set(proposals.map((p) => p.documentId))].filter((id) => !byId.get(id)!.versionId);
  for (let i = 0; i < needVersion.length; i += 200) {
    const chunk = needVersion.slice(i, i + 200).map((id) => {
      const d = byId.get(id)!;
      const meta = normalizeText(`${d.path} ${d.name}`);
      return { document_id: id, drive_modified_at: d.modifiedAt, content_hash: sha256(`meta:${meta}`), page_texts: [], page_count: 0, word_count: 0, extraction_method: "metadata_only", extraction_confidence: 0.2, search_text: meta };
    });
    const { data: vers, error } = await db.from("document_versions").insert(chunk).select("id, document_id");
    if (error) throw new Error(error.message);
    for (const v of vers ?? []) {
      byId.get(v.document_id)!.versionId = v.id;
      await db.from("documents").update({ current_version_id: v.id }).eq("id", v.document_id);
    }
  }

  const links = proposals.map((p) => ({
    document_id: p.documentId,
    version_id: byId.get(p.documentId)!.versionId,
    node_id: p.nodeId,
    school_id: p.schoolId,
    cycle_id: cycle?.id ?? null,
    requirement_ids: p.requirementIds,
    classification: p.classification,
    why_selected: p.why,
    proves: `يرتبط بـ: ${p.matched.slice(0, 6).join("، ")}`,
    needed_to_complete: byId.get(p.documentId)!.wordCount < 40 ? "التحقق من محتوى الصورة/الملف وتحديد ما يثبته تحديدا" : null,
  }));
  for (let i = 0; i < links.length; i += 500) {
    const { error } = await db.from("evidence_links").insert(links.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }

  const covered = new Set(proposals.map((p) => `${p.nodeId}|${p.schoolId}`));
  return {
    documents: docs.length,
    proposals: proposals.length,
    teachers: new Set(proposals.map((p) => p.teacher).filter(Boolean)).size,
    perSchool: schools.map((s) => ({
      schoolId: s.id,
      links: proposals.filter((p) => p.schoolId === s.id).length,
      indicators: indicators.filter((i) => covered.has(`${i.id}|${s.id}`)).length,
    })),
    totalIndicators: indicators.length,
  };
}
