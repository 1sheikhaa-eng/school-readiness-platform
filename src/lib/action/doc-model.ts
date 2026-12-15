/** نموذج وثيقة بسيط يُحوَّل إلى Word (عربي من اليمين لليسار) */
export type Block =
  | { kind: "h"; text: string }
  | { kind: "p"; text: string; bold?: boolean }
  | { kind: "bullets"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][]; widths?: number[] }
  | { kind: "note"; text: string }
  | { kind: "signatures"; roles: string[] };

export interface DocModel {
  fileName: string;
  title: string;
  subtitle: string;
  banner?: string;           // تنبيه أعلى الوثيقة (مثل: مسودة، بيانات ناقصة)
  blocks: Block[];
  sources: string[];         // من أين أُخذت كل معلومة
}
