import type { IndicatorAnalysis } from "./analyze";
import type { DocModel } from "./doc-model";
import { FORM_TEMPLATES } from "./forms";

/** تقرير منسق من نموذج مقبول، يُرفع في الدرايف شاهدا */
export function buildFormReport(item: {
  template_key: string; title: string; guidance: string | null; assignee_name: string; assignee_title: string | null;
  node_codes: string[]; responses: Record<string, string>; submitted_at: string | null; reviewed_at: string | null;
}, schoolName: string): DocModel {
  const t = FORM_TEMPLATES[item.template_key];
  const rows = (t?.fields ?? [])
    .filter((f) => !f.readonlyFromGuidance)
    .map((f) => [f.label, item.responses[f.key] ?? ""])
    .filter(([, v]) => v);
  return {
    fileName: item.title,
    title: item.title,
    subtitle: `${schoolName}${item.node_codes.length ? ` — المؤشر ${item.node_codes.join("، ")}` : ""}`,
    blocks: [
      ...(item.guidance ? [{ kind: "p" as const, text: `المطلوب: ${item.guidance}`, bold: true }] : []),
      { kind: "table", head: ["البند", "البيان"], rows, widths: [35, 65] },
      { kind: "signatures", roles: [`المنفذة: ${item.assignee_name}`, "رئيسة لجنة التميز", "قائدة المدرسة"] },
    ],
    sources: [
      `عبأته ${item.assignee_name}${item.assignee_title ? ` (${item.assignee_title})` : ""} في منصة الجاهزية بتاريخ ${item.submitted_at?.slice(0, 10) ?? ""}`,
      `اجتاز الفحص الآلي وقُبل بتاريخ ${item.reviewed_at?.slice(0, 10) ?? ""}`,
    ],
  };
}

const VERDICT: Record<string, string> = { strong: "قوي", weak: "ضعيف", pending: "بانتظار الاعتماد", rejected: "مرفوض" };

/** فهرس شواهد منظم: لكل مؤشر شواهده المقبولة أولا ثم ما ينقصه */
export function buildEvidenceIndex(title: string, schoolName: string, list: IndicatorAnalysis[], fileLink: (docId: string) => string): DocModel {
  const blocks: DocModel["blocks"] = [];
  for (const a of list) {
    blocks.push({ kind: "h", text: `${a.code} — ${a.text}` });
    const order = { strong: 0, weak: 1, pending: 2, rejected: 3 } as Record<string, number>;
    const rows = [...a.checks].sort((x, y) => order[x.verdict] - order[y.verdict]).map((c, i) => [String(i + 1), c.docName, VERDICT[c.verdict], c.reasons.join("؛ ") || "—", fileLink(c.documentId)]);
    if (rows.length) blocks.push({ kind: "table", head: ["م", "الشاهد", "التقييم", "الملاحظة", "الرابط"], rows, widths: [5, 35, 13, 27, 20] });
    else blocks.push({ kind: "p", text: "لا توجد شواهد مربوطة." });
    if (a.uncovered.length) {
      blocks.push({ kind: "p", text: "ممارسات بلا شاهد مقبول:", bold: true });
      blocks.push({ kind: "bullets", items: a.uncovered });
    }
  }
  return {
    fileName: `فهرس الشواهد - ${title}`,
    title: `فهرس الشواهد: ${title}`,
    subtitle: schoolName,
    blocks,
    sources: ["مرتب آليا من الشواهد المربوطة في المنصة وفحصها الصارم", `بتاريخ ${new Date().toISOString().slice(0, 10)}`],
  };
}
