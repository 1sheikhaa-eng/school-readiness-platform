import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { Document, Packer, Paragraph } from "docx";
import { officeToHtml, textToHtml, viewKind } from "./preview";
import { DOCX, XLSX } from "./extract";

describe("استعراض الشواهد دون تنزيل", () => {
  it("يحدد طريقة العرض لكل نوع", () => {
    expect(viewKind("application/pdf")).toBe("pdf");
    expect(viewKind("application/vnd.google-apps.document")).toBe("pdf");
    expect(viewKind("image/jpeg")).toBe("image");
    expect(viewKind(DOCX)).toBe("html");
    expect(viewKind(XLSX)).toBe("html");
    expect(viewKind("application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe("text");
  });
  it("يحول Word إلى HTML", async () => {
    const buf = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("خطة التوجيه <b>")] }] }));
    const html = await officeToHtml(buf, DOCX);
    expect(html).toContain("خطة التوجيه");
    expect(html).not.toContain("<b>");
  });
  it("يحول Excel إلى جداول ويهرب المحتوى", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("الطالبات");
    ws.addRow(["الاسم", "<script>x</script>"]);
    wb.addWorksheet("مخفية", { state: "hidden" }).addRow(["سري"]);
    const html = await officeToHtml(Buffer.from(await wb.xlsx.writeBuffer()), XLSX);
    expect(html).toContain("<h2>الطالبات</h2>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("سري");
  });
  it("النص المستخرج يُهرب", () => {
    expect(textToHtml(["<img onerror=x>"])).toContain("&lt;img");
  });
});
