import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { DOCX, PDF, XLSX } from "./extract";

/** كيف تُستعرض الوثيقة دون تنزيلها: PDF أو صورة تُرسم في الصفحة، أو HTML محوَّل من Word/Excel، أو نص مستخرج */
export type ViewKind = "pdf" | "image" | "html" | "text";

export function viewKind(mime: string): ViewKind {
  if (mime === PDF || mime.startsWith("application/vnd.google-apps.")) return "pdf"; // ملفات Google تُصدَّر PDF
  if (mime.startsWith("image/")) return "image";
  if (mime === DOCX || mime === XLSX) return "html";
  return "text";
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** يحول Word أو Excel إلى HTML آمن للعرض فقط */
export async function officeToHtml(buf: Buffer, mime: string): Promise<string> {
  if (mime === DOCX) {
    const r = await mammoth.convertToHtml({ buffer: buf });
    // mammoth لا ينقل HTML خاما من الملف، ومع ذلك نزيل أي سكربت أو معالجات أحداث احتياطا
    return r.value.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "");
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const parts: string[] = [];
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== "visible") return;
    const rows: string[] = [];
    let n = 0;
    ws.eachRow({ includeEmpty: false }, (row) => {
      if (++n > 1000) return;
      const vals = (row.values as unknown[]).slice(1);
      rows.push(`<tr>${vals.map((v) => `<td>${esc(cellText(v))}</td>`).join("")}</tr>`);
    });
    parts.push(`<h2>${esc(ws.name)}</h2><div class="sheet"><table>${rows.join("")}</table></div>${n > 1000 ? "<p>… عُرض أول 1000 صف</p>" : ""}`);
  });
  return parts.join("");
}

/** بديل أخير: النص المستخرج من الملف عند الفهرسة */
export function textToHtml(pages: string[]): string {
  return pages.map((p, i) => `<section><h2>صفحة ${i + 1}</h2><p>${esc(p).replace(/\n/g, "<br>")}</p></section>`).join("");
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("richText" in o) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("result" in o) return cellText(o.result);
    if ("text" in o) return String(o.text);
    if ("error" in o) return "";
    return "";
  }
  return String(v);
}
