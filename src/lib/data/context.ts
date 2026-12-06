import "server-only";
import { supabaseServer } from "../supabase/server";

export interface School {
  id: string;
  name_ar: string;
}
export interface Cycle {
  id: string;
  name: string;
  framework_id: string | null;
  visit_date: string | null;
}

/** المدارس التي يراها المستخدم (RLS) والدورة الحالية */
export async function loadContext() {
  const db = await supabaseServer();
  const [{ data: schools }, { data: cycle }] = await Promise.all([
    db.from("schools").select("id, name_ar").eq("is_active", true).order("name_ar"),
    db.from("evaluation_cycles").select("id, name, framework_id, visit_date").eq("is_current", true).maybeSingle(),
  ]);
  return { db, schools: (schools ?? []) as School[], cycle: (cycle ?? null) as Cycle | null };
}

export function pickSchool(schools: School[], requested?: string | string[]) {
  const id = Array.isArray(requested) ? requested[0] : requested;
  return schools.find((s) => s.id === id) ?? schools[0] ?? null;
}
