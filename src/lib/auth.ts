import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseServer } from "./supabase/server";

export type Role =
  | "complex_principal"
  | "school_principal"
  | "quality_lead"
  | "team_head"
  | "domain_lead"
  | "team_member"
  | "teacher"
  | "internal_reviewer"
  | "advisor"
  | "external_evaluator"
  | "tech_admin";

export interface Assignment {
  role: Role;
  school_id: string | null;
  valid_until: string | null;
}

export interface CurrentUser {
  id: string;
  email: string | null;
  fullName: string;
  assignments: Assignment[];
}

export const MANAGERS: Role[] = ["complex_principal", "quality_lead"];
export const APPROVERS: Role[] = ["complex_principal", "school_principal", "quality_lead"];
export const REVIEWERS: Role[] = [...APPROVERS, "team_head", "domain_lead", "internal_reviewer"];
export const PREPARERS: Role[] = [...APPROVERS, "team_head", "domain_lead", "team_member", "teacher"];

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) return null;
  const [{ data: profile }, { data: roles }] = await Promise.all([
    db.from("profiles").select("full_name, email").eq("id", data.user.id).single(),
    db.from("role_assignments").select("role, school_id, valid_from, valid_until").eq("user_id", data.user.id),
  ]);
  const now = Date.now();
  return {
    id: data.user.id,
    email: profile?.email ?? data.user.email ?? null,
    fullName: profile?.full_name || data.user.email || "",
    assignments: (roles ?? []).filter(
      (r) => Date.parse(r.valid_from) <= now && (!r.valid_until || Date.parse(r.valid_until) > now),
    ) as Assignment[],
  };
});

export async function requireUser() {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

/** يطابق دالة has_role في قاعدة البيانات (للواجهة فقط؛ الحماية الفعلية في RLS) */
export function hasRole(u: CurrentUser, roles: Role[], schoolId?: string | null) {
  return u.assignments.some(
    (a) => roles.includes(a.role) && (a.school_id === null || (schoolId != null && a.school_id === schoolId)),
  );
}
export function hasAnyScope(u: CurrentUser, roles: Role[]) {
  return u.assignments.some((a) => roles.includes(a.role));
}

export const INTERNAL_ROLES: Role[] = [...REVIEWERS, "team_member", "teacher", "advisor"];
