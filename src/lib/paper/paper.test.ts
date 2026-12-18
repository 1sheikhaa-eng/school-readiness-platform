import { describe, expect, it } from "vitest";
import { renderDocx } from "../action/docx";
import { FORM_TEMPLATES } from "../action/forms";
import { buildBlankForm, buildPaperCover, buildPaperIndex, type PaperItem } from "./docs";
import { dbError } from "./errors";

const item: PaperItem = { title: "ملف خطة التوجيه", location: "مكتب الموجهة — الخزانة 2", owner_name: "أ. نورة", contents: "الخطة\nمحاضر اللجنة، سجل الحالات", status: "approved", approved_at: "2026-12-18T10:00:00Z", code: "2-1-1-1", indicator: "نص المؤشر" };

describe("الشواهد الورقية", () => {
  it("غلاف الملف يحوي المكان وقائمة تحقق لكل محتوى", async () => {
    const m = buildPaperCover(item, "المدرسة", "1448هـ");
    const t = JSON.stringify(m.blocks);
    expect(t).toContain("مكتب الموجهة");
    expect(t).toContain("سجل الحالات");
    expect(t).toContain("معتمد بتاريخ 2026-12-18");
    const buf = await renderDocx(m);
    expect(buf.toString("latin1")).toContain("word/header1.xml");
  });
  it("الفهرس مرتب بالمؤشرات ويُنبه إذا كان فارغا", () => {
    const idx = buildPaperIndex([{ ...item, code: "3-1-1-1" }, item], "المدرسة", "1448هـ");
    const tbl = idx.blocks[0] as { rows: string[][] };
    expect(tbl.rows.map((r) => r[1])).toEqual(["2-1-1-1", "3-1-1-1"]);
    expect(buildPaperIndex([], "م", "س").banner).toBeTruthy();
  });
  it("كل نماذج المنصة لها نسخة ورقية فارغة", async () => {
    for (const k of Object.keys(FORM_TEMPLATES)) {
      const m = buildBlankForm(k, "المدرسة", "1448هـ");
      expect(m).not.toBeNull();
      await renderDocx(m!);
    }
    expect(buildBlankForm("nope", "م", "س")).toBeNull();
  });
  it("رسالة واضحة قبل تشغيل تحديث قاعدة البيانات", () => {
    expect(dbError({ code: "PGRST205", message: "x" })).toContain("تحديث قاعدة البيانات 8");
    expect(dbError({ code: "42501", message: "x" })).toContain("صلاحية");
  });
});
