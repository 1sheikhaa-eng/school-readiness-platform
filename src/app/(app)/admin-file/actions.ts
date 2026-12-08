"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { ok?: string; error?: string } | null;
const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const lines = (v: string | null) => (v ? v.split(/\n|[،,؛;]/).map((x) => x.trim()).filter(Boolean) : []);

async function done(error: { message: string } | null, ok: string): Promise<Result> {
  revalidatePath("/admin-file");
  return error ? { error: error.message.includes("row-level") ? "لا تملكين صلاحية التعديل لهذه المدرسة" : error.message } : { ok };
}

export async function updateRecord(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.from("admin_records").update({
    status: s(f, "status"), owner_name: s(f, "owner_name"), location_ref: s(f, "location_ref"),
    document_id: s(f, "document_id"), last_updated: s(f, "last_updated"), action_needed: s(f, "action_needed"),
  }).eq("id", s(f, "id"));
  return done(error, "حُفظ");
}

export async function saveCommittee(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const row = {
    name: s(f, "name"), kind: s(f, "kind") ?? "committee", purpose: s(f, "purpose"), duties: s(f, "duties"),
    chair_title: s(f, "chair_title"), secretary_title: s(f, "secretary_title"), formation_ref: s(f, "formation_ref"),
    plan_ref: s(f, "plan_ref"), meetings_plan: s(f, "meetings_plan"),
  };
  const id = s(f, "id");
  const { error } = id
    ? await db.from("committees").update(row).eq("id", id)
    : await db.from("committees").insert({ ...row, school_id: s(f, "school_id") });
  return done(error, id ? "حُفظت بيانات اللجنة" : "أضيفت اللجنة");
}

export async function addMembers(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const committee_id = s(f, "committee_id");
  const role = s(f, "member_role") ?? "member";
  // سطر لكل عضوة: الاسم - الصفة
  const rows = lines(String(f.get("names") ?? "").replace(/[،,؛;]/g, "\n")).map((l, i) => {
    const [full_name, title] = l.split(/\s+[-–—]\s+/);
    return { committee_id, full_name: full_name.trim(), title: title?.trim() ?? null, member_role: role, sort_order: i };
  });
  if (!rows.length) return { error: "اكتبي اسما واحدا على الأقل" };
  const { error } = await db.from("committee_members").insert(rows);
  return done(error, `أضيفت ${rows.length} عضوة`);
}

export async function removeMember(f: FormData) {
  const db = await supabaseServer();
  await db.from("committee_members").delete().eq("id", String(f.get("id")));
  revalidatePath("/admin-file");
}

export async function addMeeting(_: Result, f: FormData): Promise<Result> {
  const db = await supabaseServer();
  const { data, error } = await db.from("committee_meetings").insert({
    committee_id: s(f, "committee_id"), meeting_no: s(f, "meeting_no") ? Number(s(f, "meeting_no")) : null,
    held_on: s(f, "held_on"), place: s(f, "place"), agenda: s(f, "agenda"), discussion: s(f, "discussion"),
    recommendations: s(f, "recommendations"), attendees: lines(s(f, "attendees")), absentees: lines(s(f, "absentees")),
    minutes_ref: s(f, "minutes_ref"), status: s(f, "held_on") && new Date(s(f, "held_on")!) <= new Date() ? "held" : "planned",
  }).select("id").single();
  if (error) return done(error, "");
  // قرار في كل سطر: القرار | المسؤولة | التاريخ
  const decisions = String(f.get("decisions") ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [decision, owner_name, due_on] = l.split("|").map((x) => x?.trim());
    return { meeting_id: data.id, decision, owner_name: owner_name || null, due_on: /^\d{4}-\d{2}-\d{2}$/.test(due_on ?? "") ? due_on : null };
  });
  if (decisions.length) {
    const r = await db.from("meeting_decisions").insert(decisions);
    if (r.error) return done(r.error, "");
  }
  return done(null, `سُجل الاجتماع${decisions.length ? ` و${decisions.length} قرارا` : ""}`);
}

export async function setDecision(f: FormData) {
  const db = await supabaseServer();
  await db.from("meeting_decisions").update({ status: String(f.get("status")), done_note: String(f.get("done_note") ?? "") || null }).eq("id", String(f.get("id")));
  revalidatePath("/admin-file");
}
