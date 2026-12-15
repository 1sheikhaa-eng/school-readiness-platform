import { AlignmentType, BorderStyle, Document, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { Block, DocModel } from "./doc-model";

const FONT = "Sakkal Majalla";
const run = (text: string, o: { bold?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({ text, rightToLeft: true, font: { name: FONT, hint: "cs" }, bold: o.bold, boldComplexScript: o.bold, size: o.size ?? 26, sizeComplexScript: o.size ?? 26, color: o.color });
const para = (text: string, o: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number } = {}) =>
  new Paragraph({ bidirectional: true, alignment: o.align ?? AlignmentType.RIGHT, spacing: { after: o.after ?? 100 }, children: [run(text, o)] });

const border = { style: BorderStyle.SINGLE, size: 4, color: "9CA3AF" };
function table(head: string[], rows: string[][], widths?: number[]) {
  const w = widths ?? head.map(() => Math.floor(100 / head.length));
  const cell = (t: string, i: number, header: boolean) =>
    new TableCell({
      width: { size: w[i] ?? 10, type: WidthType.PERCENTAGE },
      shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: "E6F0EE" } : undefined,
      borders: { top: border, bottom: border, left: border, right: border },
      children: (t || " ").split("\n").map((line) => para(line, { bold: header, size: 22, after: 40 })),
    });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: true,
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, i, false)) })),
    ],
  });
}

function render(b: Block): (Paragraph | Table)[] {
  switch (b.kind) {
    case "h": return [para(b.text, { bold: true, size: 30, color: "0F5C4D", after: 120 })];
    case "p": return [para(b.text, { bold: b.bold })];
    case "note": return [para(b.text, { size: 22, color: "6B7280" })];
    case "bullets": return b.items.map((t) => para(`• ${t}`, { after: 60 }));
    case "table": return [table(b.head, b.rows, b.widths), para("")];
    case "signatures": return [para(""), table(b.roles, [b.roles.map(() => "الاسم:\nالتوقيع:\nالتاريخ:")])];
  }
}

export async function renderDocx(m: DocModel): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [
    para("المملكة العربية السعودية — وزارة التعليم", { size: 22, color: "6B7280", align: AlignmentType.CENTER }),
    para(m.title, { bold: true, size: 40, color: "0F5C4D", align: AlignmentType.CENTER, after: 60 }),
    para(m.subtitle, { size: 26, align: AlignmentType.CENTER, after: 200 }),
  ];
  if (m.banner) children.push(para(m.banner, { bold: true, size: 22, color: "B45309", align: AlignmentType.CENTER, after: 200 }));
  for (const b of m.blocks) children.push(...render(b));
  children.push(para(""), para("مصادر المعلومات في هذه الوثيقة:", { bold: true, size: 20, color: "6B7280" }));
  for (const s of m.sources) children.push(para(`• ${s}`, { size: 20, color: "6B7280", after: 40 }));

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, rightToLeft: true } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } }, children }],
  });
  return Packer.toBuffer(doc);
}
