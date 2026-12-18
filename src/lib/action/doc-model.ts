/** نموذج وثيقة بسيط يُحوَّل إلى Word (عربي من اليمين لليسار) */
export type Block =
  | { kind: "h"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string; bold?: boolean }
  | { kind: "bullets"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][]; widths?: number[] }
  | { kind: "note"; text: string }
  | { kind: "callout"; text: string }
  /** مخطط زمني (جانت): صف لكل إجراء، وتظلل الأشهر من from إلى to */
  | { kind: "gantt"; label: string; months: string[]; rows: { label: string; from: number; to: number }[] }
  | { kind: "pagebreak" }
  | { kind: "signatures"; roles: string[] };

export interface DocModel {
  fileName: string;
  title: string;
  subtitle: string;
  banner?: string;           // تنبيه أعلى الوثيقة (مثل: مسودة، بيانات ناقصة)
  blocks: Block[];
  sources: string[];         // من أين أُخذت كل معلومة
  landscape?: boolean;       // الخطط بالعرض لتتسع الجداول والمخطط الزمني
  letterhead?: string[];     // ديباجة الرأس الرسمية؛ الافتراضي ديباجة المدرسة
}

/** الديباجة الرسمية كما في أوراق المدرسة */
export function defaultLetterhead(schoolName: string): string[] {
  return ["المملكة العربية السعودية", "وزارة التعليم", "إدارة تعليم الرياض", "مكتب تعليم الدرعية", schoolName];
}
