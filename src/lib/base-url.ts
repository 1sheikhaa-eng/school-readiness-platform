/** رابط المنصة بلا مسافات ولا شرطة مائلة في آخره (يُستخدم في روابط الرجوع لـ Google وSupabase). */
export function appBaseUrl(): string {
  const raw = (process.env.APP_BASE_URL ?? "").trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return raw.replace(/\/+$/, "");
}
