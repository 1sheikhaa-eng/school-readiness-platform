// تُقرأ القيم وقت التشغيل (لا تُدمج وقت البناء)، فتعمل حتى لو أُضيفت المتغيرات بعد آخر بناء.
const env = (name: string): string => (process.env[name] ?? "").trim();

export const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL") || env("SUPABASE_URL");
export const supabasePublicKey = () =>
  env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ||
  env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
  env("SUPABASE_PUBLISHABLE_KEY");
export const isConfigured = () => Boolean(supabaseUrl() && supabasePublicKey());
