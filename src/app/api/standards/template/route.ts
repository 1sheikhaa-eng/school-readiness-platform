import { buildTemplateWorkbook } from "@/lib/standards/import";

export async function GET() {
  const buf = await buildTemplateWorkbook();
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="standards-import-template.xlsx"`,
    },
  });
}
