import { connection } from "next/server";
import { redirect } from "next/navigation";
import { isConfigured } from "@/lib/supabase/env";

const NAMES = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "APP_BASE_URL",
  "TOKEN_ENCRYPTION_KEY",
  "CRON_SECRET",
];

/** تعرض أسماء المتغيرات الموجودة والناقصة فقط، دون أي قيمة. */
export default async function SetupRequired() {
  await connection();
  if (isConfigured()) redirect("/");
  const status = NAMES.map((n) => ({ n, ok: Boolean((process.env[n] ?? "").trim()) }));
  return (
    <main className="mx-auto max-w-xl p-10">
      <h1 className="text-xl font-bold text-brand-900">المنصة تحتاج إعدادا أوليا</h1>
      <p className="mt-3 text-sm text-muted">
        لم تصل متغيرات الاتصال بقاعدة البيانات إلى هذه النسخة. الحالة الحالية (الأسماء فقط):
      </p>
      <ul className="mt-4 space-y-1 font-mono text-sm" dir="ltr">
        {status.map(({ n, ok }) => (
          <li key={n}>
            {ok ? "✅" : "❌"} {n}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">بيئة Vercel: {process.env.VERCEL_ENV ?? "غير معروفة"}</p>
    </main>
  );
}
