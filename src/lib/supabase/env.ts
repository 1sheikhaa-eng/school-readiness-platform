// تُقرأ القيم وقت التشغيل (لا تُدمج وقت البناء)، فتعمل حتى لو أُضيفت المتغيرات بعد آخر بناء.
const env = (name: string): string => {
  const v = (process.env[name] ?? "").trim();
  return v.includes("<") ? "" : v;
};

// رابط المشروع والمفتاح العام (publishable) عامّان بطبيعتهما ويصلان للمتصفح؛ القيم الافتراضية
// للمشروع الحالي تمنع توقف المنصة إن سقط المتغير من Vercel. المفتاح السري لا يُضمَّن أبدا.
const DEFAULT_URL = "https://vqkyzjhefnthmcmsqnfj.supabase.co";
const DEFAULT_PUBLISHABLE_KEY = "sb_publishable_RUPgVv9r4xjyCHP7X_tv-A_cghAQ14d";

export const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL") || env("SUPABASE_URL") || DEFAULT_URL;
export const supabasePublicKey = () =>
  env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ||
  env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
  env("SUPABASE_PUBLISHABLE_KEY") ||
  DEFAULT_PUBLISHABLE_KEY;
export const isConfigured = () => Boolean(supabaseUrl() && supabasePublicKey());
