import Link from "next/link";
import { Badge, Notice, PageHeader, SchoolPicker } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { HINTS, teacherOf } from "@/lib/evidence/propose";
import { buildMessage, dueInDays, gapCount, PARTIES, planAndSchedule, STRENGTH, strengthOf, type PartyReport } from "@/lib/followup/parties";
import { normalizeText, tokens } from "@/lib/text/normalize";
import { ShareMessage } from "./share";

export const maxDuration = 60;

type Doc = { id: string; name: string; folder_path: string | null; school_id: string | null };
type Link_ = { node_id: string; status: string; document_id: string };

async function pages<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = [];
  for (let a = 0; ; a += 1000) {
    const { data } = await q(a, a + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const GENERIC = new Set(["ملف", "سجل", "نظام", "بيانات", "من", "مع", "عينه", "للمتعلمين", "متابعه"].map(normalizeText));
function recordHasFiles(title: string, hay: string[]) {
  const keys = [...new Set(tokens(title).filter((t) => !GENERIC.has(t) && t.length > 2))].sort((a, b) => b.length - a.length).slice(0, 2);
  return keys.length > 0 && hay.some((h) => keys.every((k) => h.includes(k)));
}

export default async function FollowupPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser();
  const sp = await searchParams;
  const { db, schools, cycle } = await loadContext();
  const school = pickSchool(schools, sp.school);
  if (!school || !cycle?.framework_id) return <Notice tone="warn">لا توجد مدرسة أو دورة حالية.</Notice>;

  const [{ data: nodes }, links, docs, { data: records }, { data: committees }, ext] = await Promise.all([
    db.from("standard_nodes").select("id, official_code, official_text").eq("framework_id", cycle.framework_id).eq("level", "indicator"),
    pages<Link_>((a, b) => db.from("evidence_links").select("node_id, status, document_id").eq("school_id", school.id).neq("status", "rejected").order("id").range(a, b)),
    pages<Doc>((a, b) => db.from("documents").select("id, name, folder_path, school_id").or(`school_id.eq.${school.id},school_id.is.null`).not("status", "in", "(deleted,inaccessible)").order("id").range(a, b)),
    db.from("admin_records").select("title, status, owner_suggested").eq("school_id", school.id),
    db.from("committees").select("name, members:committee_members(id), meetings:committee_meetings(id, status)").eq("school_id", school.id),
    db.from("external_sources").select("name, related_codes, school_id").or(`school_id.eq.${school.id},school_id.is.null`),
  ]);

  const docById = new Map(docs.map((d) => [d.id, d]));
  const hay = docs.map((d) => normalizeText(`${d.folder_path ?? ""} ${d.name}`));
  const byCode = new Map((nodes ?? []).map((n) => [n.official_code as string, n]));
  const cnt = new Map<string, { a: number; p: number }>();
  for (const l of links) {
    const c = cnt.get(l.node_id) ?? { a: 0, p: 0 };
    if (l.status === "approved") c.a++; else c.p++;
    cnt.set(l.node_id, c);
  }
  const extFor = (code: string) => (ext.data ?? []).filter((e) => (e.related_codes as string[]).includes(code)).map((e) => e.name as string);

  // المعلمات من مجلدات المدرسة: من رفعت ما يوضح التنويع أو التقنية؟
  const teacherDocs = new Map<string, Doc[]>();
  for (const d of docs) {
    if (d.school_id !== school.id) continue;
    const t = teacherOf({ path: d.folder_path ?? "", teacherFromRoot: true });
    if (!t || t.length > 40) continue;
    teacherDocs.set(t, [...(teacherDocs.get(t) ?? []), d]);
  }
  const teachersLacking = (code: string) => {
    const node = byCode.get(code);
    const linked = new Set(links.filter((l) => l.node_id === node?.id).map((l) => docById.get(l.document_id)).filter(Boolean).map((d) => teacherOf({ path: d!.folder_path ?? "", teacherFromRoot: true })));
    const hints = (HINTS[code] ?? []).map(normalizeText);
    return [...teacherDocs.entries()]
      .filter(([t, ds]) => !linked.has(t) && !ds.some((d) => { const h = normalizeText(`${d.folder_path ?? ""} ${d.name}`); return hints.some((k) => h.includes(k)); }))
      .map(([t]) => t)
      .sort((a, b) => a.localeCompare(b, "ar"));
  };

  const reports: PartyReport[] = PARTIES.map((party) => ({
    party,
    indicators: party.codes.filter((c) => byCode.has(c)).map((code) => {
      const n = byCode.get(code)!;
      const c = cnt.get(n.id) ?? { a: 0, p: 0 };
      return { code, text: n.official_text as string, strength: strengthOf(c.a, c.p), external: extFor(code) };
    }),
    records: (records ?? []).filter((r) => party.ownerPattern.test(r.owner_suggested ?? "")).map((r) => ({ title: r.title, status: r.status, hasFiles: recordHasFiles(r.title, hay) })),
    plan: planAndSchedule(party, hay),
    committees: (committees ?? []).filter((c) => party.committees.includes(c.name)).map((c) => ({ name: c.name, members: (c.members as unknown[]).length, meetings: (c.meetings as { status: string }[]).filter((m) => m.status === "held").length })),
    ...(party.key === "academic" ? { teachersNoStrategies: teachersLacking("2-1-1-3"), teachersNoTech: teachersLacking("2-1-1-4") } : {}),
  }));

  const due = dueInDays(7);
  const open = sp.party ?? "";

  return (
    <>
      <PageHeader title="متابعة النواقص حسب الجهة" subtitle="ما ينقص كل جهة، ورسالة جاهزة للوكيلة أو المسؤولة." actions={<SchoolPicker schools={schools} current={school.id} basePath="/followup" />} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {reports.map((r) => {
          const g = gapCount(r);
          return (
            <a key={r.party.key} href={`#${r.party.key}`} className={`rounded-2xl bg-gradient-to-br ${r.party.color} p-4 text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg`}>
              <div className="text-3xl" aria-hidden>{r.party.icon}</div>
              <div className="mt-2 text-sm font-semibold leading-snug">{r.party.name}</div>
              <div className="mt-1 text-xs opacity-90">{g ? <><span className="num text-lg font-bold">{g}</span> نواقص</> : "✓ مكتمل"}</div>
            </a>
          );
        })}
      </div>

      <div className="space-y-5">
        {reports.map((r) => {
          const g = gapCount(r);
          return (
            <section key={r.party.key} id={r.party.key} className="scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
              <div className={`flex items-center justify-between bg-gradient-to-l ${r.party.color} px-5 py-3 text-white`}>
                <h2 className="flex items-center gap-2 text-lg font-bold"><span aria-hidden>{r.party.icon}</span>{r.party.name}</h2>
                <span className="rounded-full bg-white/20 px-3 py-1 text-sm">{g ? `${g} نواقص` : "مكتمل"}</span>
              </div>
              <div className="grid gap-5 p-5 lg:grid-cols-2">
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone={r.plan.plan ? "good" : "bad"}>{r.plan.plan ? "توجد خطة" : "لا توجد خطة"}</Badge>
                    <Badge tone={r.plan.schedule ? "good" : "bad"}>{r.plan.schedule ? "يوجد جدول زمني" : "لا يوجد جدول زمني"}</Badge>
                    <Badge tone={r.plan.files ? "info" : "warn"}>ملفات الجهة في المجلدات: <span className="num">{r.plan.files}</span></Badge>
                    {r.committees.map((c) => (
                      <Badge key={c.name} tone={c.members && c.meetings ? "good" : "warn"}>{c.name}: <span className="num">{c.members}</span> عضوات، <span className="num">{c.meetings}</span> اجتماعات</Badge>
                    ))}
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-brand-900">المؤشرات</h3>
                    <ul className="space-y-1.5 text-sm">
                      {r.indicators.map((i) => (
                        <li key={i.code} className="flex items-start justify-between gap-2">
                          <Link href={`/indicators/${byCode.get(i.code)!.id}?school=${school.id}`} className="hover:underline"><span className="num font-semibold">{i.code}</span> {i.text.length > 80 ? `${i.text.slice(0, 80)}…` : i.text}</Link>
                          <span className="flex shrink-0 flex-col items-end gap-1"><Badge tone={STRENGTH[i.strength].tone}>{STRENGTH[i.strength].label}</Badge>{i.external.map((e) => <span key={e} className="text-[11px] text-brand-700">🔗 {e}</span>)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {r.records.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-brand-900">السجلات</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {r.records.map((x) => (
                          <Badge key={x.title} tone={x.status === "present" ? "good" : x.status === "missing" ? "bad" : x.hasFiles ? "info" : "warn"}>{x.title}{x.status !== "present" && !x.hasFiles ? " (لا ملفات)" : ""}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {r.teachersNoStrategies && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-amber-50 p-3">
                        <h3 className="mb-1 text-sm font-semibold text-amber-900">🎯 لم يظهر تنويع الإستراتيجيات (<span className="num">{r.teachersNoStrategies.length}</span>)</h3>
                        <p className="text-xs leading-6 text-amber-900">{r.teachersNoStrategies.join("، ") || "لا أحد"}</p>
                      </div>
                      <div className="rounded-xl bg-sky-50 p-3">
                        <h3 className="mb-1 text-sm font-semibold text-sky-900">💻 لم يظهر توظيف التقنية (<span className="num">{r.teachersNoTech!.length}</span>)</h3>
                        <p className="text-xs leading-6 text-sky-900">{r.teachersNoTech!.join("، ") || "لا أحد"}</p>
                      </div>
                    </div>
                  )}
                </div>
                <details open={open === r.party.key || g > 0} className="rounded-xl border border-line p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-brand-900">✉️ الرسالة الجاهزة</summary>
                  <div className="mt-3"><ShareMessage text={buildMessage(r, school.name_ar, due)} /></div>
                </details>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
