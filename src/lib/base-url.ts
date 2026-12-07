/** قيمة متغير بيئة بعد التنظيف؛ القيم النائبة مثل "<لاحقا>" تُعامل كأنها غير مضبوطة. */
export function cleanEnv(name: string): string {
  const v = (process.env[name] ?? "").trim();
  return !v || v.includes("<") || v.includes(">") ? "" : v;
}

const DEFAULT_APP_URL = "https://school-readiness-platform-uwo7.vercel.app";

/** رابط المنصة بلا شرطة مائلة في آخره (يُستخدم في روابط الرجوع لـ Google وSupabase). */
export function appBaseUrl(): string {
  const v = cleanEnv("APP_BASE_URL");
  const raw = /^https?:\/\//.test(v) ? v : DEFAULT_APP_URL;
  return raw.replace(/\/+$/, "");
}
