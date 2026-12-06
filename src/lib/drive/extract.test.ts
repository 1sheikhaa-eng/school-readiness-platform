import ExcelJS from "exceljs";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";
import { chunk, parseBuffer, planExtraction, PPTX, GOOGLE_DOC } from "./extract";

/** يبني PDF بسيطا بصفحتين؛ الثانية فارغة (تحاكي صفحة ممسوحة) */
function tinyPdf(pageTexts: string[]): Buffer {
  const objs: string[] = [];
  const kids = pageTexts.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageTexts.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pageTexts.forEach((t, i) => {
    const content = t ? `BT /F1 12 Tf 50 700 Td (${t}) Tj ET` : "";
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out);
}

describe("خطة الاستخراج", () => {
  it("تحدد طريقة كل نوع", () => {
    expect(planExtraction(GOOGLE_DOC)).toMatchObject({ kind: "export" });
    expect(planExtraction("image/jpeg")).toEqual({ kind: "ocr" });
    expect(planExtraction(PPTX).kind).toBe("unsupported");
  });
});

describe("استخراج المحتوى", () => {
  it("PDF: نص لكل صفحة مع كشف الصفحات الممسوحة", async () => {
    const r = await parseBuffer("pdf", tinyPdf(["Remedial plan results term one baseline", ""]), "pdf");
    expect(r.pages).toHaveLength(2);
    expect(r.pages[0]).toContain("Remedial plan");
    expect(r.confidence).toBe(0.5);
  });

  it("Excel: نص لكل ورقة مع الحفاظ على العربية", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("النتائج");
    ws.addRow(["الصف", "المتوسط"]);
    ws.addRow(["الثالث", 78.5]);
    wb.addWorksheet("فارغة");
    const r = await parseBuffer("xlsx", Buffer.from(await wb.xlsx.writeBuffer()), "xlsx");
    expect(r.pages[0]).toContain("[النتائج]");
    expect(r.pages[0]).toContain("الثالث | 78.5");
  });

  it("النص الطويل يُقسم إلى مقاطع للإحالة", () => {
    const parts = chunk(Array.from({ length: 10 }, (_, i) => `فقرة ${i} ` + "ن".repeat(900)).join("\n\n"), 3000);
    expect(parts.length).toBeGreaterThan(2);
  });
});

describe("تشفير الرموز", () => {
  it("يشفر ويفك ويكشف العبث", () => {
    const k = randomBytes(32);
    const enc = encryptSecret("refresh-token-123", k);
    expect(enc).not.toContain("refresh");
    expect(decryptSecret(enc, k)).toBe("refresh-token-123");
    const tampered = enc.slice(0, -4) + "AAAA";
    expect(() => decryptSecret(tampered, k)).toThrow();
  });
});
