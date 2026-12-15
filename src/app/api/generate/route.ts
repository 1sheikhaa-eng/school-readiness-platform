import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, hasAnyScope, INTERNAL_ROLES } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { renderDocx } from "@/lib/action/docx";
import type { DocModel } from "@/lib/action/doc-model";
import { analyzeSchool, loadActionItems, loadMembers, loadYear } from "@/lib/action/load";
import { buildPlan, PLAN_SPECS } from "@/lib/action/plans";
import { buildEvidenceIndex, buildFormReport } from "@/lib/action/reports";
import { PARTIES } from "@/lib/followup/parties";
import { appBaseUrl } from "@/lib/base-url";

export const maxDuration = 60;

const VERDICT: Record<string, string> = { strong: "قوي", weak: "ضعيف", pending: "بانتظار الاعتماد", rejected: "مرفوض" };

/** يولد وثيقة Word: خطة (plan)، أو تقرير نموذج مقبول (report)، أو فهرس شواهد جهة (index) */
export async function GET(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || !hasAnyScope(me, INTERNAL_ROLES)) return new NextResponse("غير مصرح", { status: 401 });
  const q = req.nextUrl.searchParams;
  const { db, schools, cycle } = await loadContext();
  const school = pickSchool(schools, q.get("school") ?? undefined);
  if (!school || !cycle?.framework_id) return new NextResponse("لا توجد مدرسة أو دورة حالية", { status: 404 });
  const today = new Date().toISOString().slice(0, 10);
  let model: DocModel | null = null;

  const kind = q.get("kind");
  if (kind === "plan") {
    const spec = PLAN_SPECS[q.get("key") ?? ""];
    if (!spec) return new NextResponse("خطة غير معروفة", { status: 404 });
    const [{ analyses }, year, committees, { items }, { data: results }] = await Promise.all([
      analyzeSchool(db, school, cycle.framework_id, cycle.id),
      loadYear(db, cycle.id),
      loadMembers(db, school.id),
      loadActionItems(db, school.id),
      db.from("official_results").select("result_text, node:standard_nodes(official_code)").eq("school_id", school.id).not("node_id", "is", null),
    ]);
    const base = items.find((i) => i.template_key === spec.baselineForm && i.status === "accepted");
    model = buildPlan(spec, {
      schoolName: school.name_ar, yearLabel: year.label, yearStart: year.starts_on, yearEnd: year.ends_on,
      committee: committees.find((c) => spec.committee.test(c.name)) ?? null,
      baseline: base?.responses ?? null, baselineBy: base?.assignee_name ?? null, baselineOn: base?.submitted_at?.slice(0, 10) ?? null,
      evidence: analyses.filter((a) => spec.codes.includes(a.code)).flatMap((a) => a.checks.map((c) => ({ code: a.code, docName: c.docName, verdict: VERDICT[c.verdict] }))),
      results: (results ?? []).map((r) => ({ code: (r.node as unknown as { official_code: string } | null)?.official_code ?? "", text: r.result_text as string })).filter((r) => spec.codes.includes(r.code)),
      generatedOn: today,
    });
  } else if (kind === "report") {
    const { data: item } = await db.from("action_items").select("*").eq("id", q.get("item") ?? "").maybeSingle();
    if (!item || item.status !== "accepted") return new NextResponse("النموذج غير مقبول بعد", { status: 404 });
    const s = schools.find((x) => x.id === item.school_id);
    model = buildFormReport(item, s?.name_ar ?? "");
  } else if (kind === "index") {
    const party = PARTIES.find((p) => p.key === q.get("party"));
    const { analyses } = await analyzeSchool(db, school, cycle.framework_id, cycle.id);
    const list = party ? analyses.filter((a) => party.codes.includes(a.code)) : analyses;
    model = buildEvidenceIndex(party?.name ?? "كل المؤشرات", school.name_ar, list, (id) => `${appBaseUrl()}/evidence/${id}`);
  }
  if (!model) return new NextResponse("طلب غير صحيح", { status: 400 });

  const buf = await renderDocx(model);
  const name = `${model.fileName.replace(/[\\/:*?"<>|]/g, "-")}.docx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="document.docx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
