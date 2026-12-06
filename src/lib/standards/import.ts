import ExcelJS from "exceljs";
import { z } from "zod";

/**
 * استيراد المعايير من قالب Excel يُعبّأ من الوثيقة الرسمية.
 * لا يحتوي النظام على أي معايير مدمجة؛ كل بند يُنسب لمصدره وصفحته.
 *
 * ورقة "nodes": level | key | parent_key | official_code | official_text | source_page | provenance |
 *   is_critical | official_weight | official_weight_source | applies_to_stages | verification_tools |
 *   potential_evidence | judgment_criteria | verification_note
 * ورقة "requirements": indicator_key | description | dimension | provenance | source_page | internal_weight
 */

export const NODE_COLUMNS = [
  "level",
  "key",
  "parent_key",
  "official_code",
  "official_text",
  "source_page",
  "provenance",
  "is_critical",
  "official_weight",
  "official_weight_source",
  "applies_to_stages",
  "verification_tools",
  "potential_evidence",
  "judgment_criteria",
  "verification_note",
] as const;

export const REQUIREMENT_COLUMNS = [
  "indicator_key",
  "description",
  "dimension",
  "provenance",
  "source_page",
  "internal_weight",
] as const;

const list = (v: unknown) =>
  String(v ?? "")
    .split(/[;؛\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
const bool = (v: unknown) => ["1", "true", "نعم", "yes", "y", "✓"].includes(String(v ?? "").trim().toLowerCase());
const str = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

const ProvenanceSchema = z.enum(["official", "platform_suggested", "school_defined"]);

export const NodeRowSchema = z
  .object({
    level: z.enum(["domain", "standard", "indicator"]),
    key: z.string().min(1),
    parent_key: z.string().nullable(),
    official_code: z.string().nullable(),
    official_text: z.string().min(2),
    source_page: z.string().nullable(),
    provenance: ProvenanceSchema,
    is_critical: z.boolean(),
    official_weight: z.number().nullable(),
    official_weight_source: z.string().nullable(),
    applies_to_stages: z.array(z.string()),
    verification_tools: z.array(z.string()),
    potential_evidence: z.array(z.string()),
    judgment_criteria: z.string().nullable(),
    verification_note: z.string().nullable(),
  })
  .superRefine((r, ctx) => {
    if (r.provenance === "official" && !r.source_page)
      ctx.addIssue({ code: "custom", message: "البند الرسمي يتطلب رقم الصفحة في الوثيقة المرجعية" });
    if (r.official_weight !== null && !r.official_weight_source)
      ctx.addIssue({ code: "custom", message: "الوزن الرسمي يتطلب ذكر مرجعه؛ إن لم يكن منشورا اتركيه فارغا" });
    if (r.official_weight !== null && r.provenance !== "official")
      ctx.addIssue({ code: "custom", message: "لا يُسجل وزن رسمي لبند غير رسمي" });
    if (r.level === "domain" && r.parent_key)
      ctx.addIssue({ code: "custom", message: "المجال لا يكون له أب" });
    if (r.level !== "domain" && !r.parent_key)
      ctx.addIssue({ code: "custom", message: "المعيار والمؤشر يتطلبان parent_key" });
  });
export type NodeRow = z.infer<typeof NodeRowSchema>;

export const RequirementRowSchema = z
  .object({
    indicator_key: z.string().min(1),
    description: z.string().min(2),
    dimension: z.enum(["planning", "implementation", "coverage", "measurement", "impact", "compliance", "other"]),
    provenance: ProvenanceSchema,
    source_page: z.string().nullable(),
    internal_weight: z.number().positive(),
  })
  .superRefine((r, ctx) => {
    if (r.provenance === "official" && !r.source_page)
      ctx.addIssue({ code: "custom", message: "المتطلب الرسمي يتطلب رقم الصفحة" });
  });
export type RequirementRow = z.infer<typeof RequirementRowSchema>;

export interface ImportIssue {
  sheet: string;
  row: number;
  message: string;
}

export interface ParsedFramework {
  nodes: NodeRow[];
  requirements: RequirementRow[];
  issues: ImportIssue[];
  warnings: ImportIssue[];
}

function sheetRows(ws: ExcelJS.Worksheet | undefined): { row: number; values: Record<string, unknown> }[] {
  if (!ws) return [];
  const header: string[] = [];
  ws.getRow(1).eachCell((cell, col) => (header[col] = String(cell.value ?? "").trim()));
  const out: { row: number; values: Record<string, unknown> }[] = [];
  ws.eachRow((r, idx) => {
    if (idx === 1) return;
    const values: Record<string, unknown> = {};
    let any = false;
    r.eachCell({ includeEmpty: true }, (cell, col) => {
      const key = header[col];
      if (!key) return;
      let v: unknown = cell.value;
      if (v && typeof v === "object" && "richText" in (v as object))
        v = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
      if (v && typeof v === "object" && "result" in (v as object)) v = (v as { result: unknown }).result;
      if (v !== null && v !== undefined && String(v).trim() !== "") any = true;
      values[key] = v;
    });
    if (any) out.push({ row: idx, values });
  });
  return out;
}

export async function parseFrameworkWorkbook(buf: ArrayBuffer | Buffer): Promise<ParsedFramework> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  const issues: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const nodes: NodeRow[] = [];
  const requirements: RequirementRow[] = [];

  const nodeSheet = wb.getWorksheet("nodes");
  if (!nodeSheet) issues.push({ sheet: "nodes", row: 0, message: "ورقة nodes غير موجودة في الملف" });

  for (const { row, values: v } of sheetRows(nodeSheet)) {
    const w = str(v.official_weight);
    const parsed = NodeRowSchema.safeParse({
      level: str(v.level),
      key: str(v.key) ?? "",
      parent_key: str(v.parent_key),
      official_code: str(v.official_code),
      official_text: str(v.official_text) ?? "",
      source_page: str(v.source_page),
      provenance: str(v.provenance) ?? "official",
      is_critical: bool(v.is_critical),
      official_weight: w === null ? null : Number(w),
      official_weight_source: str(v.official_weight_source),
      applies_to_stages: list(v.applies_to_stages),
      verification_tools: list(v.verification_tools),
      potential_evidence: list(v.potential_evidence),
      judgment_criteria: str(v.judgment_criteria),
      verification_note: str(v.verification_note),
    });
    if (!parsed.success) {
      for (const i of parsed.error.issues) issues.push({ sheet: "nodes", row, message: `${i.path.join(".") || ""} ${i.message}`.trim() });
      continue;
    }
    if (parsed.data.provenance === "official" && !parsed.data.official_code)
      warnings.push({ sheet: "nodes", row, message: "بند رسمي بلا رمز: سيظهر تنبيه بضرورة التحقق من الرمز في المرجع" });
    nodes.push(parsed.data);
  }

  // سلامة الهرم
  const byKey = new Map<string, NodeRow>();
  for (const n of nodes) {
    if (byKey.has(n.key)) issues.push({ sheet: "nodes", row: 0, message: `المفتاح ${n.key} مكرر` });
    byKey.set(n.key, n);
  }
  const expectedParent: Record<string, string> = { standard: "domain", indicator: "standard" };
  for (const n of nodes) {
    if (!n.parent_key) continue;
    const p = byKey.get(n.parent_key);
    if (!p) issues.push({ sheet: "nodes", row: 0, message: `${n.key}: الأب ${n.parent_key} غير موجود` });
    else if (p.level !== expectedParent[n.level])
      issues.push({ sheet: "nodes", row: 0, message: `${n.key}: لا يصح أن يكون ${n.level} تحت ${p.level}` });
  }
  const codes = new Map<string, string>();
  for (const n of nodes) {
    if (!n.official_code) continue;
    if (codes.has(n.official_code))
      issues.push({ sheet: "nodes", row: 0, message: `الرمز الرسمي ${n.official_code} مكرر (${codes.get(n.official_code)} و ${n.key})` });
    codes.set(n.official_code, n.key);
  }

  for (const { row, values: v } of sheetRows(wb.getWorksheet("requirements"))) {
    const w = str(v.internal_weight);
    const parsed = RequirementRowSchema.safeParse({
      indicator_key: str(v.indicator_key) ?? "",
      description: str(v.description) ?? "",
      dimension: str(v.dimension) ?? "other",
      provenance: str(v.provenance) ?? "platform_suggested",
      source_page: str(v.source_page),
      internal_weight: w === null ? 1 : Number(w),
    });
    if (!parsed.success) {
      for (const i of parsed.error.issues) issues.push({ sheet: "requirements", row, message: `${i.path.join(".")} ${i.message}`.trim() });
      continue;
    }
    const ind = byKey.get(parsed.data.indicator_key);
    if (!ind || ind.level !== "indicator") {
      issues.push({ sheet: "requirements", row, message: `المؤشر ${parsed.data.indicator_key} غير موجود` });
      continue;
    }
    requirements.push(parsed.data);
  }

  const indicatorsWithoutReq = nodes.filter(
    (n) => n.level === "indicator" && !requirements.some((r) => r.indicator_key === n.key),
  );
  if (indicatorsWithoutReq.length)
    warnings.push({
      sheet: "requirements",
      row: 0,
      message: `${indicatorsWithoutReq.length} مؤشرا بلا متطلبات إثبات؛ لن تُحسب لها درجة الاكتمال حتى تُضاف`,
    });

  return { nodes, requirements, issues, warnings };
}

/** قالب فارغ للتعبئة من الوثيقة الرسمية (بلا أي محتوى رسمي مفترض) */
export async function buildTemplateWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.views = [{ rightToLeft: true } as ExcelJS.WorkbookView];
  const n = wb.addWorksheet("nodes", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  n.addRow([...NODE_COLUMNS]);
  n.getRow(1).font = { bold: true };
  const r = wb.addWorksheet("requirements", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  r.addRow([...REQUIREMENT_COLUMNS]);
  r.getRow(1).font = { bold: true };
  const help = wb.addWorksheet("تعليمات", { views: [{ rightToLeft: true }] });
  [
    "انسخي النصوص من الوثيقة الرسمية حرفيا دون تعديل.",
    "level: domain أو standard أو indicator. key: مفتاح داخلي فريد (مثل D1 أو D1-S2-I3) تختارينه للربط فقط.",
    "parent_key: مفتاح الأب (المعيار للمؤشر، والمجال للمعيار).",
    "official_code: الرمز كما ورد في الوثيقة. اتركيه فارغا إن لم يرد رمز، ولا تخترعي رمزا.",
    "source_page: رقم الصفحة في الوثيقة. إلزامي للبنود الرسمية.",
    "provenance: official للبنود الرسمية، platform_suggested للمقترحات، school_defined لبنود المجمع الداخلية.",
    "official_weight: فقط إذا كان الوزن منشورا رسميا، مع official_weight_source. وإلا اتركيه فارغا.",
    "is_critical: نعم للمؤشرات المرتبطة بالسلامة وحماية الطلبة والاشتراطات النظامية (تصنيف داخلي لمنع المتوسطات من إخفائها).",
    "القوائم (المراحل، أدوات التحقق، الشواهد المحتملة) تُفصل بفاصلة منقوطة ;",
    "ورقة requirements: متطلبات الإثبات لكل مؤشر. dimension: planning/implementation/coverage/measurement/impact/compliance/other.",
  ].forEach((t) => help.addRow([t]));
  help.getColumn(1).width = 140;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
