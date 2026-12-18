import type { DocModel } from "../action/doc-model";
import { FORM_TEMPLATES } from "../action/forms";

export interface PaperItem {
  title: string; location: string; owner_name: string | null; contents: string | null;
  status: string; approved_at: string | null; code: string; indicator: string;
}

const STATUS: Record<string, string> = { approved: "معتمد", pending: "بانتظار الاعتماد", rejected: "مرفوض" };
const lines = (t: string | null) => (t ?? "").split(/\n|،|;|؛/).map((x) => x.trim()).filter(Boolean);

/** غلاف يوضع في مقدمة الملف الورقي: المؤشر، المكان، قائمة تحقق المحتويات، والتواقيع */
export function buildPaperCover(p: PaperItem, schoolName: string, yearLabel: string): DocModel {
  const items = lines(p.contents);
  return {
    fileName: `غلاف ${p.title}`,
    title: p.title,
    subtitle: `${schoolName} — ${yearLabel}`,
    blocks: [
      { kind: "table", head: ["البند", "البيان"], widths: [30, 70], rows: [
        ["رمز المؤشر", p.code],
        ["نص المؤشر", p.indicator],
        ["مكان الملف", p.location],
        ["المسؤولة عن الملف", p.owner_name ?? ""],
        ["حالة الاعتماد", `${STATUS[p.status] ?? p.status}${p.approved_at ? ` بتاريخ ${p.approved_at.slice(0, 10)}` : ""}`],
      ] },
      { kind: "h2", text: "محتويات الملف (قائمة تحقق)" },
      { kind: "table", head: ["م", "المحتوى", "موجود", "ملاحظة"], widths: [6, 60, 12, 22],
        rows: (items.length ? items : ["", "", "", "", ""]).map((x, i) => [String(i + 1), x, "☐", ""]) },
      { kind: "h2", text: "سجل الاطلاع والتحديث" },
      { kind: "table", head: ["التاريخ", "الإجراء (إضافة، تحديث، اطلاع)", "الاسم", "التوقيع"], widths: [18, 42, 22, 18], rows: Array.from({ length: 6 }, () => ["", "", "", ""]) },
      { kind: "signatures", roles: [`المسؤولة: ${p.owner_name ?? ""}`, "رئيسة لجنة التميز", "قائدة المدرسة"] },
    ],
    sources: ["مولّد من الشواهد الورقية المسجلة في منصة الجاهزية"],
  };
}

/** فهرس الملفات الورقية مرتبا بالمؤشرات، يُعلّق عند خزانة الملفات أو يُسلم للمقيّم */
export function buildPaperIndex(list: PaperItem[], schoolName: string, yearLabel: string): DocModel {
  const sorted = [...list].sort((a, b) => a.code.localeCompare(b.code, "ar", { numeric: true }));
  return {
    fileName: "فهرس الملفات الورقية",
    title: "فهرس الملفات والشواهد الورقية",
    subtitle: `${schoolName} — ${yearLabel}`,
    banner: list.length ? undefined : "لا توجد شواهد ورقية مسجلة في المنصة بعد.",
    blocks: [
      { kind: "table", head: ["م", "المؤشر", "الملف", "المكان", "المسؤولة", "الحالة"], widths: [5, 12, 30, 25, 16, 12],
        rows: sorted.map((p, i) => [String(i + 1), p.code, p.title, p.location, p.owner_name ?? "", STATUS[p.status] ?? p.status]) },
    ],
    sources: ["مولّد من الشواهد الورقية المسجلة في منصة الجاهزية", `بتاريخ ${new Date().toISOString().slice(0, 10)}`],
  };
}

/** نسخة ورقية فارغة من نموذج المنصة، لمن تعبئ باليد ثم يُصوَّر ويُرفع */
export function buildBlankForm(key: string, schoolName: string, yearLabel: string): DocModel | null {
  const t = FORM_TEMPLATES[key];
  if (!t) return null;
  const rows = t.fields.filter((f) => !f.readonlyFromGuidance && f.type !== "url").map((f) => [
    f.label + (f.hint ? `\n(${f.hint})` : ""),
    f.type === "select" && f.options ? f.options.map((o) => `☐ ${o}`).join("   ") : f.type === "textarea" ? "\n\n\n" : "",
  ]);
  return {
    fileName: `نموذج ورقي - ${t.title}`,
    title: t.title,
    subtitle: `${schoolName} — ${yearLabel}`,
    blocks: [
      { kind: "p", text: t.intro },
      { kind: "table", head: ["البند", "البيان"], widths: [40, 60], rows },
      { kind: "note", text: "بعد التعبئة: صوّري النموذج وارفعيه في المنصة أو احفظيه في الملف الورقي للمؤشر." },
      { kind: "signatures", roles: ["المعبئة", "رئيسة لجنة التميز", "قائدة المدرسة"] },
    ],
    sources: ["نسخة ورقية من نماذج منصة الجاهزية"],
  };
}
