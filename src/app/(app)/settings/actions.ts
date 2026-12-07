"use server";
import { appBaseUrl } from "@/lib/base-url";
import { revalidatePath } from "next/cache";
import { getCurrentUser, hasRole, MANAGERS, type Role } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const list = (v: string | null) => (v ? v.split(/[,،;؛]/).map((x) => x.trim()).filter(Boolean) : []);

async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string): Promise<Result> {
  const { error } = await fn();
  revalidatePath("/settings");
  return error ? { error: error.message } : { ok };
}

export async function addSchool(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  return run(() => db.from("schools").insert({
    name_ar: s(f, "name_ar"), name_en: s(f, "name_en"), license_no: s(f, "license_no"),
    curricula: list(s(f, "curricula")), languages: list(s(f, "languages")),
  }), "أضيفت المدرسة");
}

export async function addStage(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  return run(() => db.from("stages").insert({
    school_id: s(f, "school_id"), name_ar: s(f, "name_ar"), track: s(f, "track"),
    department: s(f, "department"), grades: list(s(f, "grades")),
  }), "أضيفت المرحلة");
}

export async function addYearAndCycle(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const label = s(f, "label");
  let { data: year } = await db.from("academic_years").select("id").eq("label", label).maybeSingle();
  if (!year) {
    const r = await db.from("academic_years").insert({ label, starts_on: s(f, "starts_on"), ends_on: s(f, "ends_on") }).select("id").single();
    if (r.error) return { error: r.error.message };
    year = r.data;
  }
  if (f.get("is_current")) await db.from("evaluation_cycles").update({ is_current: false }).eq("is_current", true);
  return run(() => db.from("evaluation_cycles").insert({
    academic_year_id: year!.id, name: s(f, "cycle_name"), framework_id: s(f, "framework_id"),
    visit_date: s(f, "visit_date"), is_current: Boolean(f.get("is_current")),
  }), "أضيفت الدورة التقويمية");
}

export async function updateCycle(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  return run(() => db.from("evaluation_cycles").update({ framework_id: s(f, "framework_id"), visit_date: s(f, "visit_date") }).eq("id", s(f, "id")), "حُدّثت الدورة");
}

/** دعوة مستخدم بالبريد (تتطلب دور إدارة) ثم إسناد دوره */
export async function inviteUser(_: Result, f: FormData): Promise<Result> {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"])) return { error: "لا تملكين صلاحية دعوة المستخدمين" };
  const email = s(f, "email");
  const role = s(f, "role") as Role | null;
  if (!email || !role) return { error: "البريد والدور مطلوبان" };
  if (!hasRole(me, MANAGERS) && !["teacher", "team_member", "tech_admin"].includes(role))
    return { error: "مسؤول النظام التقني لا يسند أدوارا قيادية أو اعتمادية" };
  const admin = supabaseAdmin();
  let userId: string | undefined;
  const invite = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: s(f, "full_name") ?? "" },
    redirectTo: `${appBaseUrl()}/auth/callback`,
  });
  if (invite.error) {
    // المستخدم موجود مسبقا: نبحث عنه
    const { data: p } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
    if (!p) return { error: invite.error.message };
    userId = p.id;
  } else userId = invite.data.user?.id;
  if (s(f, "full_name")) await admin.from("profiles").update({ full_name: s(f, "full_name") }).eq("id", userId);
  // إسناد الدور بجلسة المستخدم الحالي لتطبق قواعد الحوكمة والسجل الرقابي
  const db = await supabaseServer();
  return run(() => db.from("role_assignments").insert({
    user_id: userId, role, school_id: s(f, "school_id"), valid_until: s(f, "valid_until"),
    reason: s(f, "reason"), change_reason: s(f, "reason"),
  }), `أُرسلت الدعوة إلى ${email} وأُسند الدور`);
}

export async function addRole(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  return run(() => db.from("role_assignments").insert({
    user_id: s(f, "user_id"), role: s(f, "role"), school_id: s(f, "school_id"),
    valid_until: s(f, "valid_until"), reason: s(f, "reason"), change_reason: s(f, "reason"),
  }), "أُسند الدور");
}

export async function removeRole(f: FormData) {
  const db = await supabaseServer();
  await db.from("role_assignments").delete().eq("id", String(f.get("id")));
  revalidatePath("/settings");
}
