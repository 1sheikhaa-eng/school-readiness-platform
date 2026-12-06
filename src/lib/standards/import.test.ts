import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildTemplateWorkbook, NODE_COLUMNS, parseFrameworkWorkbook, REQUIREMENT_COLUMNS } from "./import";

// بيانات اختبار وهمية صريحة (TEST-*) وليست معايير رسمية
async function book(nodes: (string | number | null)[][], reqs: (string | number | null)[][] = []) {
  const wb = new ExcelJS.Workbook();
  const n = wb.addWorksheet("nodes");
  n.addRow([...NODE_COLUMNS]);
  nodes.forEach((r) => n.addRow(r));
  const r = wb.addWorksheet("requirements");
  r.addRow([...REQUIREMENT_COLUMNS]);
  reqs.forEach((x) => r.addRow(x));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const row = (o: Partial<Record<(typeof NODE_COLUMNS)[number], string | number | null>>) =>
  NODE_COLUMNS.map((c) => o[c] ?? null);

describe("استيراد المعايير", () => {
  it("يقبل هرما سليما", async () => {
    const p = await parseFrameworkWorkbook(
      await book(
        [
          row({ level: "domain", key: "D", official_code: "TEST-D", official_text: "مجال اختبار", source_page: "3" }),
          row({ level: "standard", key: "S", parent_key: "D", official_code: "TEST-S", official_text: "معيار اختبار", source_page: "4" }),
          row({ level: "indicator", key: "I", parent_key: "S", official_code: "TEST-I", official_text: "مؤشر اختبار", source_page: "5", applies_to_stages: "ابتدائي; متوسط" }),
        ],
        [["I", "متطلب اختبار", "implementation", "platform_suggested", null, 2]],
      ),
    );
    expect(p.issues).toEqual([]);
    expect(p.nodes).toHaveLength(3);
    expect(p.nodes[2].applies_to_stages).toEqual(["ابتدائي", "متوسط"]);
    expect(p.requirements[0].internal_weight).toBe(2);
  });

  it("يرفض البند الرسمي بلا صفحة والوزن بلا مرجع", async () => {
    const p = await parseFrameworkWorkbook(
      await book([
        row({ level: "domain", key: "D", official_text: "مجال" }),
        row({ level: "domain", key: "D2", official_text: "مجال 2", source_page: "1", official_weight: 10 }),
      ]),
    );
    expect(p.issues.map((i) => i.message).join(" ")).toContain("رقم الصفحة");
    expect(p.issues.map((i) => i.message).join(" ")).toContain("مرجعه");
  });

  it("يكشف الأب المفقود والمستوى الخطأ والرمز المكرر", async () => {
    const p = await parseFrameworkWorkbook(
      await book([
        row({ level: "domain", key: "D", official_code: "X", official_text: "مجال", source_page: "1" }),
        row({ level: "indicator", key: "I", parent_key: "D", official_code: "X", official_text: "مؤشر", source_page: "1" }),
        row({ level: "standard", key: "S", parent_key: "NOPE", official_text: "معيار", source_page: "1" }),
      ]),
    );
    const msgs = p.issues.map((i) => i.message).join(" | ");
    expect(msgs).toContain("غير موجود");
    expect(msgs).toContain("لا يصح");
    expect(msgs).toContain("مكرر");
  });

  it("ينبه إلى البند الرسمي بلا رمز والمؤشر بلا متطلبات", async () => {
    const p = await parseFrameworkWorkbook(
      await book([
        row({ level: "domain", key: "D", official_text: "مجال", source_page: "1" }),
        row({ level: "standard", key: "S", parent_key: "D", official_text: "معيار", source_page: "1" }),
        row({ level: "indicator", key: "I", parent_key: "S", official_text: "مؤشر", source_page: "1" }),
      ]),
    );
    expect(p.issues).toEqual([]);
    expect(p.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("القالب الفارغ لا يحتوي بنودا", async () => {
    const p = await parseFrameworkWorkbook(await buildTemplateWorkbook());
    expect(p.nodes).toHaveLength(0);
    expect(p.issues).toEqual([]);
  });
});
