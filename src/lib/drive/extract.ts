import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { extractText as pdfText, getDocumentProxy } from "unpdf";

/**
 * استخراج المحتوى الفعلي للملفات (لا يُكتفى باسم الملف).
 * يعيد نص كل صفحة/ورقة/شريحة مستقلا لتمكين الإحالة إلى موضع الإثبات.
 */

export const GOOGLE_DOC = "application/vnd.google-apps.document";
export const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";
export const GOOGLE_SLIDES = "application/vnd.google-apps.presentation";
export const GOOGLE_FOLDER = "application/vnd.google-apps.folder";
export const PDF = "application/pdf";
export const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export type ExtractPlan =
  | { kind: "export"; exportMime: string; parser: "text" | "xlsx" | "pdf" }
  | { kind: "download"; parser: "pdf" | "docx" | "xlsx" | "text" }
  | { kind: "ocr" }
  | { kind: "unsupported"; reason: string };

export function planExtraction(mime: string): ExtractPlan {
  switch (mime) {
    case GOOGLE_DOC:
      return { kind: "export", exportMime: "text/plain", parser: "text" };
    case GOOGLE_SHEET:
      return { kind: "export", exportMime: XLSX, parser: "xlsx" };
    case GOOGLE_SLIDES:
      // التصدير إلى PDF يحفظ تقسيم الشرائح كصفحات
      return { kind: "export", exportMime: PDF, parser: "pdf" };
    case PDF:
      return { kind: "download", parser: "pdf" };
    case DOCX:
      return { kind: "download", parser: "docx" };
    case XLSX:
      return { kind: "download", parser: "xlsx" };
    case "text/plain":
    case "text/csv":
      return { kind: "download", parser: "text" };
  }
  if (mime.startsWith("image/")) return { kind: "ocr" };
  if (mime === PPTX) return { kind: "unsupported", reason: "ملفات PowerPoint الأصلية: حوّليها إلى Google Slides أو PDF (الدعم المباشر في المرحلة الثانية)" };
  if (mime === "application/msword" || mime === "application/vnd.ms-excel")
    return { kind: "unsupported", reason: "صيغة Office قديمة (.doc/.xls): احفظيها بالصيغة الحديثة" };
  return { kind: "unsupported", reason: `نوع غير مدعوم: ${mime}` };
}

export interface Extracted {
  pages: string[];
  method: string;
  confidence: number; // 0..1
  needsOcr: boolean;
}

const clean = (s: string) => s.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export async function parseBuffer(parser: "pdf" | "docx" | "xlsx" | "text", buf: Buffer, method: string): Promise<Extracted> {
  if (parser === "text") {
    const t = clean(buf.toString("utf8"));
    // Google Docs تُصدَّر كنص واحد؛ نقسمه إلى مقاطع ~3000 حرف لتسهيل الإحالة
    return { pages: chunk(t, 3000), method, confidence: 1, needsOcr: false };
  }
  if (parser === "docx") {
    const r = await mammoth.extractRawText({ buffer: buf });
    return { pages: chunk(clean(r.value), 3000), method, confidence: r.messages.length ? 0.9 : 1, needsOcr: false };
  }
  if (parser === "xlsx") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const pages: string[] = [];
    wb.eachSheet((ws) => {
      const lines: string[] = [`[${ws.name}]`];
      ws.eachRow((row) => {
        const vals = (row.values as unknown[]).slice(1).map((v) => cellText(v));
        if (vals.some((v) => v !== "")) lines.push(vals.join(" | "));
      });
      pages.push(clean(lines.join("\n")));
    });
    return { pages, method, confidence: 1, needsOcr: false };
  }
  // PDF
  const doc = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await pdfText(doc, { mergePages: false });
  const pages = text.map(clean);
  const chars = pages.reduce((a, p) => a + p.length, 0);
  const emptyPages = pages.filter((p) => p.length < 20).length;
  // صفحات بلا نص = غالبا ممسوحة ضوئيا
  const needsOcr = pages.length > 0 && emptyPages / pages.length > 0.5;
  const confidence = pages.length === 0 ? 0 : Math.max(0, 1 - emptyPages / pages.length) * (chars > 0 ? 1 : 0);
  return { pages, method, confidence: Math.round(confidence * 100) / 100, needsOcr };
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("richText" in o) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("result" in o) return cellText(o.result);
    if ("text" in o) return String(o.text);
    return "";
  }
  return String(v);
}

export function chunk(text: string, size: number): string[] {
  if (!text) return [];
  const paras = text.split(/\n\n+/);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + "\n\n" + p).length > size && cur) {
      out.push(cur);
      cur = p;
    } else cur = cur ? cur + "\n\n" + p : p;
  }
  if (cur) out.push(cur);
  return out;
}
