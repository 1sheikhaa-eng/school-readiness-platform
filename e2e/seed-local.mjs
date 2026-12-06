// بذر بيانات اختبار على Supabase المحلي فقط (يرفض العمل على أي خادم آخر).
// البيانات وهمية صراحة (TEST) ولا تمثل معايير أو مدارس حقيقية.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url ?? "")) {
  console.error("seed-local يعمل على Supabase المحلي فقط");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const PASSWORD = "Test-Password-12345";
const users = {
  lead: { email: "lead@test.local", name: "مسؤولة التقويم (اختبار)", role: "quality_lead", school: null },
  principal: { email: "principal@test.local", name: "مديرة المجمع (اختبار)", role: "complex_principal", school: null },
  reviewerA: { email: "reviewer.a@test.local", name: "مراجعة مدرسة أ (اختبار)", role: "internal_reviewer", school: "A" },
  memberA: { email: "member.a@test.local", name: "عضو فريق أ (اختبار)", role: "team_member", school: "A" },
  memberB: { email: "member.b@test.local", name: "عضو فريق ب (اختبار)", role: "team_member", school: "B" },
  tech: { email: "tech@test.local", name: "المسؤول التقني (اختبار)", role: "tech_admin", school: null },
};

const must = (r, what) => { if (r.error) { console.error(what, r.error); process.exit(1); } return r.data; };

const schoolA = must(await db.from("schools").insert({ name_ar: "مدرسة أ (اختبار)" }).select("id").single(), "school");
const schoolB = must(await db.from("schools").insert({ name_ar: "مدرسة ب (اختبار)" }).select("id").single(), "school");
const ids = {};
for (const [k, u] of Object.entries(users)) {
  const r = must(await db.auth.admin.createUser({ email: u.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: u.name } }), "user");
  ids[k] = r.user.id;
  must(await db.from("role_assignments").insert({ user_id: r.user.id, role: u.role, school_id: u.school === "A" ? schoolA.id : u.school === "B" ? schoolB.id : null, reason: "بذر اختبار" }), "role");
}
const year = must(await db.from("academic_years").insert({ label: "TEST-YEAR", starts_on: "2026-08-01", ends_on: "2027-06-30" }).select("id").single(), "year");
must(await db.from("evaluation_cycles").insert({ academic_year_id: year.id, name: "دورة اختبار", is_current: true, visit_date: "2026-12-20" }), "cycle");

// وثائق تحاكي ناتج المزامنة (لا يوجد Google في البيئة المحلية)
const conn = must(await db.from("drive_connections").insert({ owner_id: ids.lead, google_email: "drive@test.local", refresh_token_enc: "LOCAL-TEST", scopes: "drive.readonly" }).select("id").single(), "conn");
const rootA = must(await db.from("drive_roots").insert({ connection_id: conn.id, folder_id: "LOCALTESTFOLDERA", folder_name: "شواهد مدرسة أ (اختبار)", school_id: schoolA.id }).select("id").single(), "root");
const rootB = must(await db.from("drive_roots").insert({ connection_id: conn.id, folder_id: "LOCALTESTFOLDERB", folder_name: "شواهد مدرسة ب (اختبار)", school_id: schoolB.id }).select("id").single(), "root");
async function doc(root, school, name, pages) {
  const d = must(await db.from("documents").insert({ root_id: root, school_id: school, drive_file_id: name, name, mime_type: "application/pdf", status: "extracted" }).select("id").single(), "doc");
  const v = must(await db.from("document_versions").insert({ document_id: d.id, page_texts: pages, page_count: pages.length, word_count: 50, extraction_confidence: 1, language: "ar", search_text: pages.join(" ") }).select("id").single(), "ver");
  must(await db.from("documents").update({ current_version_id: v.id }).eq("id", d.id), "cur");
  return d.id;
}
await doc(rootA.id, schoolA.id, "تقرير برنامج مهارات التفكير (اختبار).pdf", ["خطة برنامج تنمية مهارات التفكير العليا للفصل الأول", "تقرير تنفيذ الورش في الصفوف مع سجلات الحضور"]);
await doc(rootB.id, schoolB.id, "خطة الإخلاء (اختبار).pdf", ["خطة الإخلاء والسلامة"]);
console.log(JSON.stringify({ schoolA: schoolA.id, schoolB: schoolB.id, password: PASSWORD }));
