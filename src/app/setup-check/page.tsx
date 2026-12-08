import { connection } from "next/server";
import { headers } from "next/headers";
import { supabasePublicKey, supabaseUrl } from "@/lib/supabase/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { appBaseUrl, cleanEnv } from "@/lib/base-url";
import { key } from "@/lib/drive/crypto";
import { driveForRefreshToken, googleClientId } from "@/lib/drive/google";

type Row = { name: string; ok: boolean | null; note: string };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

async function safe(name: string, fn: () => Promise<[boolean | null, string]>): Promise<Row> {
  try {
    const [ok, note] = await fn();
    return { name, ok, note };
  } catch (e) {
    return { name, ok: false, note: errMsg(e) };
  }
}

/** فحص شامل للإعداد: يعرض الحالة فقط، ولا يعرض أي قيمة سرية. */
export default async function SetupCheck() {
  await connection();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const base = appBaseUrl();
  const redirectUri = `${base}/api/drive/callback`;
  const rows: Row[] = [];

  // 1) المتغيرات: هل فيها قيم ناقصة أو قيم نموذجية مثل <...>
  const raw = (n: string) => (process.env[n] ?? "").trim();
  for (const n of ["APP_BASE_URL", "TOKEN_ENCRYPTION_KEY", "CRON_SECRET", "GOOGLE_CLIENT_SECRET", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_CLIENT_ID", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) {
    const v = raw(n);
    if (v && v !== cleanEnv(n)) rows.push({ name: `متغير ${n}`, ok: null, note: "قيمة نموذجية تتجاهلها المنصة (لا تضر)" });
  }

  // 2) رابط المنصة
  rows.push({
    name: "رابط المنصة",
    ok: host ? base.endsWith(host) : null,
    note: host && !base.endsWith(host) ? `تفتحين ${host} والصحيح ${base.replace("https://", "")}` : base,
  });

  // 3) Supabase: المفتاح العام
  rows.push(
    await safe("Supabase المفتاح العام", async () => {
      const r = await fetch(`${supabaseUrl()}/auth/v1/settings`, { headers: { apikey: supabasePublicKey() }, cache: "no-store" });
      return [r.ok, r.ok ? "يعمل" : `رفض الخادم (${r.status})`];
    }),
  );

  // 4) Supabase: المفتاح السري والبيانات
  let admin: ReturnType<typeof supabaseAdmin> | null = null;
  let adminNote = "SUPABASE_SECRET_KEY ناقص أو ليس بصيغة sb_secret_";
  try {
    admin = supabaseAdmin();
    const { error } = await admin.from("schools").select("id", { count: "exact", head: true });
    if (error) {
      adminNote = error.message;
      admin = null;
    } else adminNote = "يعمل";
  } catch (e) {
    adminNote = errMsg(e);
    admin = null;
  }
  const db = admin;
  rows.push({ name: "Supabase المفتاح السري", ok: !!db, note: adminNote });
  const count = async (t: string, f?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!db) throw new Error("المفتاح السري لا يعمل");
    let q = db.from(t).select("id", { count: "exact", head: true });
    if (f) q = f(q);
    const { count: c, error } = await q;
    if (error) throw new Error(error.message);
    return c ?? 0;
  };
  rows.push(await safe("جداول قاعدة البيانات", async () => { await count("audit_log"); return [true, "موجودة"]; }));
  rows.push(await safe("سرعة الاتصال بقاعدة البيانات", async () => {
    const ms = await fastest(() => count("schools"));
    return [ms < 120, `${ms} ملّي ثانية للطلب · منطقة خادم المنصة: ${process.env.VERCEL_REGION ?? "غير معروفة"}${ms >= 120 ? " · الخادم بعيد عن قاعدة البيانات: اجعلي منطقة Vercel نفس منطقة Supabase" : ""}`];
  }));
  rows.push(await safe("المستخدمون", async () => { const c = await count("profiles"); return [c > 0, `${c} مستخدم`]; }));
  rows.push(await safe("صلاحية قائدة الجودة", async () => { const c = await count("role_assignments", (q) => q.eq("role", "quality_lead")); return [c > 0, c ? `${c} حساب` : "لا يوجد حساب بصلاحية quality_lead"]; }));
  rows.push(await safe("المدارس", async () => { const c = await count("schools"); return [c > 0, c ? `${c} مدرسة` : "لم يُشغَّل ملف التعبئة الأولية"]; }));
  rows.push(await safe("المعايير", async () => { const c = await count("standard_nodes"); return [c > 0, c ? `${c} عنصر` : "لم يُشغَّل ملف التعبئة الأولية"]; }));
  rows.push(await safe("نتائج التقويم الرسمية", async () => { const c = await count("official_results"); return [c > 0, c ? `${c} نتيجة` : "لم يُشغَّل ملف التعبئة الأولية"]; }));

  // 5) مفاتيح التطبيق
  rows.push(await safe("مفتاح التشفير", async () => { key(); return [true, "سليم"]; }));
  rows.push({ name: "مفتاح المزامنة الدورية", ok: !!cleanEnv("CRON_SECRET"), note: cleanEnv("CRON_SECRET") ? "موجود" : "CRON_SECRET ناقص" });

  // 6) Google: سر العميل يُختبر فعليا مع Google
  const secret = cleanEnv("GOOGLE_CLIENT_SECRET");
  rows.push(
    await safe("Google سر العميل", async () => {
      if (!secret) return [false, "GOOGLE_CLIENT_SECRET ناقص في Vercel"];
      const r = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: googleClientId(), client_secret: secret, code: "setup-check", grant_type: "authorization_code", redirect_uri: redirectUri }),
        cache: "no-store",
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (j.error === "invalid_grant") return [true, "Google قبل المعرّف والسر"];
      if (j.error === "invalid_client" || j.error === "unauthorized_client") return [false, "Google رفض السر: ليس سر هذا العميل"];
      if (j.error === "redirect_uri_mismatch") return [false, `أضيفي في Google هذا الرابط: ${redirectUri}`];
      return [null, j.error ?? `رد غير متوقع (${r.status})`];
    }),
  );

  // 7) ربط Drive الفعلي
  rows.push(
    await safe("ربط Google Drive", async () => {
      if (!db) return [false, "المفتاح السري لا يعمل"];
      const { data } = await db.from("drive_connections").select("google_email, refresh_token_enc").is("revoked_at", null).order("created_at", { ascending: false }).limit(1);
      const c = data?.[0];
      if (!c) return [null, "لم يُربط بعد: من صفحة Drive اضغطي ربط"];
      const drive = driveForRefreshToken(c.refresh_token_enc);
      await drive.files.list({ pageSize: 1, fields: "files(id)" });
      return [true, `مربوط ويقرأ الملفات (${c.google_email})`];
    }),
  );

  const bad = rows.filter((r) => r.ok === false).length;
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-xl font-bold text-brand-900">فحص الإعداد الشامل</h1>
      <p className={`mt-2 text-sm font-semibold ${bad ? "text-red-700" : "text-green-700"}`}>
        {bad ? `${bad} مشكلة تحتاج إصلاح` : "كل الإعدادات سليمة"}
      </p>
      <table className="mt-4 w-full text-sm">
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b">
              <td className="py-2 pe-2">{r.ok === null ? "⚪" : r.ok ? "✅" : "❌"}</td>
              <td className="py-2 pe-3 font-medium">{r.name}</td>
              <td className="py-2 text-muted">{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-6 rounded border p-3 text-xs text-muted" dir="ltr">
        <div>Google redirect URI: {redirectUri}</div>
        <div>Supabase redirect URL: {base}/auth/callback</div>
        <div>Vercel: {process.env.VERCEL_ENV ?? "?"} · {process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "?"} · {(process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7)}</div>
      </div>
    </main>
  );
}

/** أسرع زمن من ثلاث محاولات، بالملّي ثانية */
async function fastest(fn: () => Promise<unknown>) {
  const t: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s0 = performance.now();
    await fn();
    t.push(Math.round(performance.now() - s0));
  }
  return Math.min(...t);
}
