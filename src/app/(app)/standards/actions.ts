"use server";
import { revalidatePath } from "next/cache";
import { parseFrameworkWorkbook } from "@/lib/standards/import";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;

export async function importFramework(_: Result, f: FormData): Promise<Result> {
  const file = f.get("file") as File | null;
  if (!file || file.size === 0) return { error: "اختاري ملف Excel المعبأ من الوثيقة الرسمية" };
  const parsed = await parseFrameworkWorkbook(Buffer.from(await file.arrayBuffer()));
  if (parsed.issues.length) {
    return {
      error:
        `لم يُستورد شيء. ${parsed.issues.length} خطأ: ` +
        parsed.issues.slice(0, 8).map((i) => `[${i.sheet}${i.row ? " سطر " + i.row : ""}] ${i.message}`).join(" · "),
    };
  }
  if (!parsed.nodes.length) return { error: "الملف لا يحتوي أي بند" };

  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  const { data: fw, error } = await db
    .from("standards_frameworks")
    .insert({
      title: String(f.get("title") ?? "").trim(),
      issuer: String(f.get("issuer") ?? "").trim(),
      version_label: String(f.get("version_label") ?? "").trim(),
      approved_on: String(f.get("approved_on") ?? "") || null,
      source_title: String(f.get("source_title") ?? "").trim(),
      source_url: String(f.get("source_url") ?? "").trim() || null,
      imported_by: auth.user?.id,
      status: "draft",
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const ids = new Map<string, string>();
  try {
    for (const level of ["domain", "standard", "indicator"] as const) {
      const rows = parsed.nodes.filter((n) => n.level === level);
      for (let i = 0; i < rows.length; i++) {
        const n = rows[i];
        const { data, error: e } = await db
          .from("standard_nodes")
          .insert({
            framework_id: fw.id,
            parent_id: n.parent_key ? ids.get(n.parent_key) : null,
            level,
            official_code: n.official_code,
            official_text: n.official_text,
            source_page: n.source_page,
            provenance: n.provenance,
            is_critical: n.is_critical,
            official_weight: n.official_weight,
            official_weight_source: n.official_weight_source,
            applies_to_stages: n.applies_to_stages,
            verification_tools: n.verification_tools,
            potential_evidence: n.potential_evidence,
            judgment_criteria: n.judgment_criteria,
            verification_note:
              n.verification_note ?? (n.provenance === "official" && !n.official_code ? "لم يرد رمز في الملف المستورد: يلزم التحقق من المرجع الرسمي" : null),
            sort_order: parsed.nodes.indexOf(n),
          })
          .select("id")
          .single();
        if (e) throw new Error(`${n.key}: ${e.message}`);
        ids.set(n.key, data.id);
      }
    }
    if (parsed.requirements.length) {
      const { error: e } = await db.from("indicator_requirements").insert(
        parsed.requirements.map((r, i) => ({
          node_id: ids.get(r.indicator_key),
          description: r.description,
          dimension: r.dimension,
          provenance: r.provenance,
          source_page: r.source_page,
          internal_weight: r.internal_weight,
          sort_order: i,
        })),
      );
      if (e) throw new Error(e.message);
    }
  } catch (e) {
    await db.from("standards_frameworks").delete().eq("id", fw.id);
    return { error: `أُلغي الاستيراد كاملا: ${(e as Error).message}` };
  }
  revalidatePath("/standards");
  return {
    ok:
      `استُورد ${parsed.nodes.length} بندا و${parsed.requirements.length} متطلب إثبات كمسودة. ` +
      (parsed.warnings.length ? `تنبيهات: ${parsed.warnings.map((w) => w.message).join(" · ")}` : ""),
  };
}

export async function setFrameworkStatus(f: FormData) {
  const db = await supabaseServer();
  await db.from("standards_frameworks").update({ status: String(f.get("status")) }).eq("id", String(f.get("id")));
  revalidatePath("/standards");
}

export async function toggleCritical(f: FormData) {
  const db = await supabaseServer();
  await db.from("standard_nodes").update({ is_critical: f.get("value") === "1" }).eq("id", String(f.get("id")));
  revalidatePath(`/standards/${f.get("fw")}`);
}

export async function addRequirement(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("indicator_requirements").insert({
    node_id: String(f.get("node_id")),
    description: String(f.get("description") ?? "").trim(),
    dimension: String(f.get("dimension") ?? "other"),
    provenance: String(f.get("provenance") ?? "platform_suggested"),
    source_page: String(f.get("source_page") ?? "").trim() || null,
    internal_weight: Number(f.get("internal_weight") ?? 1),
  });
  revalidatePath("/indicators");
  return error ? { error: error.message } : { ok: "أضيف المتطلب" };
}
