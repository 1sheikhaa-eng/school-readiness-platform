import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, ImageRun, Packer, PageBreak, PageNumber, PageOrientation,
  Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import { defaultLetterhead, type Block, type DocModel } from "./doc-model";
import { LOGO_JPG_BASE64, LOGO_SIZE } from "./logo";

const FONT = "Sakkal Majalla";
const GREEN = "0F5C4D";
type Align = (typeof AlignmentType)[keyof typeof AlignmentType];
interface RunOpt { bold?: boolean; size?: number; color?: string }
const run = (text: string, o: RunOpt = {}) =>
  new TextRun({ text, rightToLeft: true, font: { name: FONT, hint: "cs" }, bold: o.bold, boldComplexScript: o.bold, size: o.size ?? 26, sizeComplexScript: o.size ?? 26, color: o.color });
const para = (text: string, o: RunOpt & { align?: Align; after?: number; before?: number } = {}) =>
  new Paragraph({ bidirectional: true, alignment: o.align ?? AlignmentType.RIGHT, spacing: { after: o.after ?? 100, before: o.before ?? 0 }, children: [run(text, o)] });

const line = { style: BorderStyle.SINGLE, size: 4, color: "9CA3AF" };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const allBorders = { top: line, bottom: line, left: line, right: line };
const noBorders = { top: none, bottom: none, left: none, right: none };
const fill = (c: string) => ({ type: ShadingType.CLEAR, color: "auto", fill: c });

/** رابط قابل للنقر داخل خلية جدول (مثل رابط الشاهد في Drive) */
const link = (url: string) =>
  new Paragraph({ bidirectional: true, alignment: AlignmentType.RIGHT, spacing: { after: 30 }, children: [new ExternalHyperlink({ link: url, children: [new TextRun({ text: "فتح الشاهد ↗", style: "Hyperlink", rightToLeft: true, font: { name: FONT, hint: "cs" }, size: 21, sizeComplexScript: 21, color: "0563C1", underline: {} })] })] });

let W = 10206; // عرض منطقة الكتابة بوحدة DXA، يُضبط حسب اتجاه الصفحة
const dxa = (pct: number) => Math.round((W * pct) / 100);

function table(head: string[], rows: string[][], widths?: number[]) {
  const raw = widths ?? head.map(() => 100 / head.length);
  const sum = raw.reduce((a, x) => a + x, 0) || 100;
  const w = raw.map((x) => (x * 100) / sum);
  const cell = (t: string, i: number, header: boolean) =>
    new TableCell({
      width: { size: dxa(w[i] ?? 10), type: WidthType.DXA },
      shading: header ? fill("E6F0EE") : undefined,
      borders: allBorders,
      verticalAlign: VerticalAlign.CENTER,
      children: (t || " ").split("\n").map((l) => (/^https?:\/\/\S+$/.test(l) && !header ? link(l) : para(l, { bold: header, size: 21, after: 30 }))),
    });
  return new Table({
    width: { size: W, type: WidthType.DXA },
    columnWidths: w.map(dxa),
    visuallyRightToLeft: true,
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false)) })),
    ],
  });
}

/** مخطط جانت: عمود للإجراء ثم عمود لكل شهر، والأشهر الفعالة مظللة */
function gantt(b: Extract<Block, { kind: "gantt" }>) {
  const first = 30;
  const mw = (100 - first) / Math.max(1, b.months.length);
  const head = new TableRow({
    tableHeader: true,
    children: [b.label, ...b.months].map((t, i) => new TableCell({
      width: { size: dxa(i === 0 ? first : mw), type: WidthType.DXA }, shading: fill("E6F0EE"), borders: allBorders,
      verticalAlign: VerticalAlign.CENTER,
      children: t.split("\n").map((l) => para(l, { bold: true, size: i === 0 ? 21 : 17, after: 0, align: i === 0 ? AlignmentType.RIGHT : AlignmentType.CENTER })),
    })),
  });
  const rows = b.rows.map((r) => new TableRow({
    cantSplit: true,
    children: [
      new TableCell({ width: { size: dxa(first), type: WidthType.DXA }, borders: allBorders, children: [para(r.label, { size: 19, after: 20 })] }),
      ...b.months.map((_, m) => new TableCell({
        width: { size: dxa(mw), type: WidthType.DXA }, borders: allBorders,
        shading: m >= r.from && m <= r.to ? fill("2F8F7A") : undefined,
        children: [para(" ", { size: 12, after: 0 })],
      })),
    ],
  }));
  return new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [dxa(first), ...b.months.map(() => dxa(mw))], visuallyRightToLeft: true, rows: [head, ...rows] });
}

function callout(text: string) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W], visuallyRightToLeft: true,
    rows: [new TableRow({ cantSplit: true, children: [new TableCell({
      width: { size: W, type: WidthType.DXA },
      shading: fill("F3F8F7"), borders: { ...noBorders, right: { style: BorderStyle.SINGLE, size: 24, color: GREEN } },
      margins: { top: 80, bottom: 80, left: 120, right: 160 },
      children: text.split("\n").map((l) => para(l, { size: 23, after: 40 })),
    })] })],
  });
}

function render(b: Block): (Paragraph | Table)[] {
  switch (b.kind) {
    case "h": return [para(b.text, { bold: true, size: 30, color: GREEN, after: 100, before: 160 })];
    case "h2": return [para(b.text, { bold: true, size: 26, color: "1F2937", after: 80, before: 80 })];
    case "p": return [para(b.text, { bold: b.bold })];
    case "note": return [para(b.text, { size: 21, color: "6B7280" })];
    case "bullets": return b.items.map((t) => para(`• ${t}`, { after: 50 }));
    case "table": return [table(b.head, b.rows, b.widths), para("", { after: 60 })];
    case "callout": return [callout(b.text), para("", { after: 60 })];
    case "gantt": return [gantt(b), para("", { after: 60 })];
    case "pagebreak": return [new Paragraph({ children: [new PageBreak()] })];
    case "signatures": return [para(""), table(b.roles, [b.roles.map(() => "الاسم:\nالتوقيع:\nالتاريخ:")])];
  }
}

/** رأس كل صفحة: الديباجة الرسمية يمينا، والشعار في الوسط، وعنوان الوثيقة والعام يسارا */
function letterhead(m: DocModel) {
  const lines = m.letterhead ?? defaultLetterhead(m.subtitle.split(" — ")[0] ?? "");
  const h = 70;
  const logo = new ImageRun({
    type: "jpg", data: Buffer.from(LOGO_JPG_BASE64, "base64"),
    transformation: { width: Math.round((LOGO_SIZE.width / LOGO_SIZE.height) * h), height: h },
  });
  const cell = (children: Paragraph[], w: number) => new TableCell({ width: { size: dxa(w), type: WidthType.DXA }, borders: noBorders, verticalAlign: VerticalAlign.CENTER, children });
  const small = (t: string, align: Align, bold = false) => para(t, { size: 18, bold, after: 0, align, color: "1F2937" });
  const year = m.subtitle.split(" — ")[1] ?? "";
  return new Header({
    children: [
      new Table({
        width: { size: W, type: WidthType.DXA }, columnWidths: [dxa(38), dxa(24), dxa(38)], visuallyRightToLeft: true,
        rows: [new TableRow({ children: [
          cell(lines.map((l, i) => small(l, AlignmentType.CENTER, i === lines.length - 1)), 38),
          cell([new Paragraph({ alignment: AlignmentType.CENTER, children: [logo] })], 24),
          cell([small(m.title, AlignmentType.CENTER, true), small(year, AlignmentType.CENTER)], 38),
        ] })],
      }),
      new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: GREEN, space: 1 } }, spacing: { after: 120 }, children: [] }),
    ],
  });
}

function footer() {
  return new Footer({
    children: [new Paragraph({
      bidirectional: true, alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ rightToLeft: true, font: { name: FONT, hint: "cs" }, size: 18, sizeComplexScript: 18, color: "6B7280", children: ["صفحة ", PageNumber.CURRENT, " من ", PageNumber.TOTAL_PAGES] }),
      ],
    })],
  });
}

export async function renderDocx(m: DocModel): Promise<Buffer> {
  W = (m.landscape ? 16838 : 11906) - 1700;
  const children: (Paragraph | Table)[] = [
    para(m.title, { bold: true, size: 40, color: GREEN, align: AlignmentType.CENTER, after: 40 }),
    para(m.subtitle, { size: 26, align: AlignmentType.CENTER, after: 160 }),
  ];
  if (m.banner) children.push(para(m.banner, { bold: true, size: 22, color: "B45309", align: AlignmentType.CENTER, after: 160 }));
  for (const b of m.blocks) children.push(...render(b));
  children.push(para(""), para("مصادر المعلومات في هذه الوثيقة:", { bold: true, size: 20, color: "6B7280" }));
  for (const s of m.sources) children.push(para(`• ${s}`, { size: 20, color: "6B7280", after: 30 }));

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, rightToLeft: true } } } },
    sections: [{
      properties: {
        page: {
          size: m.landscape ? { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 } : undefined,
          margin: { top: 2300, bottom: 900, left: 850, right: 850, header: 400, footer: 400 },
        },
      },
      headers: { default: letterhead(m) },
      footers: { default: footer() },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}
