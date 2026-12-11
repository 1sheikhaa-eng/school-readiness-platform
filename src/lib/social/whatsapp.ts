/** تحليل ملف المحادثة المصدَّر من واتساب (أندرويد أو آيفون، عربي أو إنجليزي) */
export interface WaMessage {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  author: string;
  text: string;
  attachments: string[];
}

const CLEAN = /[‎‏‪-‮⁦-⁩﻿]/g;
const toLatin = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const IOS = /^\[(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?|ص|م)?\]\s*([^:]{1,80}?):\s?([\s\S]*)$/;
const ANDROID = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?|ص|م)?\s*[-–]\s*([^:]{1,80}?):\s?([\s\S]*)$/;
const FILE = /([^<>:/\\\n•]+?\.(?:jpe?g|png|webp|heic|gif|pdf|docx?|xlsx?|pptx?|mp4|mov|3gp|opus|ogg|m4a|mp3|aac|vcf|txt))(?=\s|$|>|\))/iu;
const ATTACH_MARK = /<\s*(?:attached|مرفق|المرفق)\s*:\s*([^>]+)>|\((?:file attached|ملف مرفق)\)/i;
const OMITTED = /^(?:<[^>]*omitted>|[^\s]+ omitted|تم استبعاد .*|.*(?:غير مضمن|محذوف).*|This message was deleted|تم حذف هذه الرسالة|null)$/i;
const PHONE = /(?:\+?966|00966|0)?5\d(?:[\s-]?\d){7}/g;

export function parseWhatsApp(raw: string): WaMessage[] {
  const lines = toLatin(raw.replace(CLEAN, "").replace(/ | /g, " ")).split(/\r?\n/);
  type Head = { a: number; b: number; c: number; h: number; m: number; ap?: string; author: string; text: string };
  const heads: (Head | null)[] = [];
  const msgs: Head[] = [];
  for (const line of lines) {
    const m = line.match(IOS) ?? line.match(ANDROID);
    if (m) {
      const h: Head = { a: +m[1], b: +m[2], c: +m[3], h: +m[4], m: +m[5], ap: m[6], author: m[7].trim(), text: m[8] };
      msgs.push(h);
      heads.push(h);
    } else if (msgs.length) {
      msgs[msgs.length - 1].text += `\n${line}`;
    }
  }
  // ترتيب اليوم والشهر: إن تجاوز الأول 12 فهو يوم؛ وإن تجاوز الثاني 12 فالترتيب شهر/يوم؛ الافتراضي يوم/شهر
  const yearFirst = msgs.some((x) => x.a > 31);
  const monthFirst = !yearFirst && msgs.some((x) => x.b > 12) && !msgs.some((x) => x.a > 12);
  return msgs.map((x) => {
    let y: number, mo: number, d: number;
    if (yearFirst) [y, mo, d] = [x.a, x.b, x.c];
    else if (monthFirst) [mo, d, y] = [x.a, x.b, x.c];
    else [d, mo, y] = [x.a, x.b, x.c];
    if (y < 100) y += 2000;
    let hh = x.h;
    const ap = (x.ap ?? "").toLowerCase().replace(/\./g, "");
    if ((ap === "pm" || ap === "م") && hh < 12) hh += 12;
    if ((ap === "am" || ap === "ص") && hh === 12) hh = 0;
    const attachments: string[] = [];
    let text = x.text;
    const mark = text.match(ATTACH_MARK);
    if (mark) {
      const name = mark[1]?.trim() ?? text.replace(ATTACH_MARK, "").match(FILE)?.[1]?.trim();
      if (name) attachments.push(name);
      text = text.replace(ATTACH_MARK, "").replace(name ?? "\u0000", "").replace(/•\s*\d+\s*(?:pages?|صفحات?|صفحة)/i, "");
    }
    text = text.replace(PHONE, "[رقم]").trim();
    if (OMITTED.test(text)) text = "";
    return {
      date: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      time: `${String(hh).padStart(2, "0")}:${String(x.m).padStart(2, "0")}`,
      author: x.author.replace(PHONE, "[رقم]"),
      text,
      attachments,
    };
  });
}

export const MEDIA_KIND = (name: string): "image" | "doc" | "skip" => {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["jpg", "jpeg", "png", "heic", "gif"].includes(ext)) return "image";
  if (["pdf", "docx", "xlsx", "pptx"].includes(ext)) return "doc";
  return "skip";
};
export const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", gif: "image/gif",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** مفتاح مطابقة اسم المرفق مع اسم الملف داخل الضغط (دون علامات الاتجاه والمسافات الزائدة) */
export const fileKey = (n: string) => n.normalize("NFC").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
