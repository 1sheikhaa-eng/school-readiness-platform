/** يتعرف على رابط قناة تلجرام أو ملف محادثة واتساب في الدرايف */
export function parseSocialLink(url: string): { kind: "telegram" | "whatsapp"; ref: string } | null {
  const tg = url.match(/t\.me\/(?:s\/)?([A-Za-z0-9_]{4,})/);
  if (tg && tg[1] !== "joinchat") return { kind: "telegram", ref: tg[1] };
  const d = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/) ?? url.match(/[?&]id=([\w-]{20,})/);
  if (d) return { kind: "whatsapp", ref: d[1] };
  return null;
}
