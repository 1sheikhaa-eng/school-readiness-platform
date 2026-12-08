import Link from "next/link";
import { Badge, Notice, PageHeader, SchoolPicker } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadContext, pickSchool } from "@/lib/data/context";
import { fetchAll } from "@/lib/data/fetch-all";
import { HINTS, teacherOf } from "@/lib/evidence/propose";
import { SCHOOL_GUIDE, TEAM_FORMS } from "@/lib/followup/school-guide";
import { buildMessage, dueInDays, gapCount, itemFound, itemStates, mergeItems, needsFromParty, PARTIES, planAndSchedule, STRENGTH, strengthOf, TEACHER_CODES, teacherNeeds, type PartyReport, type TeacherMatrix } from "@/lib/followup/parties";
import { normalizeText, tokens } from "@/lib/text/normalize";
import { ShareMessage } from "./share";

export const maxDuration = 60;

type Doc = { id: string; name: string; folder_path: string | null; school_id: string | null };
type Link_ = { node_id: string; status: string; document_id: string };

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
    db.from("standard_nodes").select("id, official_code, official_text, potential_evidence, reqs:indicator_requirements(description, sort_order)").eq("framework_id", cycle.framework_id).eq("level", "indicator"),
    fetchAll<Link_>(
      () => db.from("evidence_links").select("id", { count: "exact", head: true }).eq("school_id", school.id).neq("status", "rejected"),
      (a, b) => db.from("evidence_links").select("node_id, status, document_id").eq("school_id", school.id).neq("status", "rejected").order("id").range(a, b),
    ),
    fetchAll<Doc>(
      () => db.from("documents").select("id", { count: "exact", head: true }).or(`school_id.eq.${school.id},school_id.is.null`).not("status", "in", "(deleted,inaccessible)"),
      (a, b) => db.from("documents").select("id, name, folder_path, school_id").or(`school_id.eq.${school.id},school_id.is.null`).not("status", "in", "(deleted,inaccessible)").order("id").range(a, b),
    ),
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
  // ملفات كل مؤشر المربوطة، للتحقق من أي الشواهد المحتملة موجودة فعلا
  const linkedHay = new Map<string, string[]>();
  for (const l of links) {
    const d = docById.get(l.document_id);
    if (d) linkedHay.set(l.node_id, [...(linkedHay.get(l.node_id) ?? []), normalizeText(`${d.folder_path ?? ""} ${d.name}`)]);
  }
  const itemsOf = (n: { potential_evidence: string[] | null; reqs: unknown }) => {
    const pe = (n.potential_evidence ?? []).filter(Boolean);
    if (pe.length) return pe;
    return ((n.reqs as { description: string; sort_order: number }[] | null) ?? []).sort((a, b) => a.sort_order - b.sort_order).map((r) => r.description.split(" — ")[0].trim()).filter(Boolean);
  };
  const extFor = (code: string) => (ext.data ?? []).filter((e) => (e.related_codes as string[]).includes(code)).map((e) => e.name as string);

  // المعلمات من مجلدات المدرسة: من رفعت ما يوضح التنويع أو التقنية؟
  const teacherDocs = new Map<string, Doc[]>();
  for (const d of docs) {
    if (d.school_id !== school.id) continue;
    const t = teacherOf({ path: d.folder_path ?? "", teacherFromRoot: true });
    if (!t || t.length > 40) continue;
    teacherDocs.set(t, [...(teacherDocs.get(t) ?? []), d]);
  }
  const teacherHas = (code: string) => {
    const node = byCode.get(code);
    const linked = new Set(links.filter((l) => l.node_id === node?.id).map((l) => docById.get(l.document_id)).filter(Boolean).map((d) => teacherOf({ path: d!.folder_path ?? "", teacherFromRoot: true })));
    const hints = (HINTS[code] ?? []).map(normalizeText);
    return (t: string, ds: Doc[]) => linked.has(t) || ds.some((d) => { const h = normalizeText(`${d.folder_path ?? ""} ${d.name}`); return hints.some((k) => h.includes(k)); });
  };
  const tCodes = Object.keys(TEACHER_CODES).filter((c) => byCode.has(c));
  const checks = tCodes.map(teacherHas);
  const matrix: TeacherMatrix = {
    codes: tCodes,
    rows: [...teacherDocs.entries()].sort(([a], [b]) => a.localeCompare(b, "ar")).map(([t, ds]) => ({ teacher: t, has: checks.map((f) => f(t, ds)) })),
  };

  const reports: PartyReport[] = PARTIES.map((party) => ({
    party,
    indicators: party.codes.filter((c) => byCode.has(c)).map((code) => {
      const n = byCode.get(code)!;
      const c = cnt.get(n.id) ?? { a: 0, p: 0 };
      const g = SCHOOL_GUIDE[code];
      return {
        code, text: n.official_text as string, strength: strengthOf(c.a, c.p), external: extFor(code),
        items: itemStates(mergeItems(g?.records ?? [], itemsOf(n)), linkedHay.get(n.id) ?? [], hay),
        practices: g?.practices ?? [], responsible: g?.responsible ?? "",
      };
    }),
    records: [
      ...(records ?? []).filter((r) => party.ownerPattern.test(r.owner_suggested ?? "")).map((r) => ({ title: r.title, status: r.status, hasFiles: recordHasFiles(r.title, hay) })),
      ...(party.key === "leadership" ? TEAM_FORMS.map((f) => ({ title: f, status: "not_checked", hasFiles: itemFound(f, hay) })) : []),
    ],
    plan: planAndSchedule(party, hay),
    committees: (committees ?? []).filter((c) => party.committees.includes(c.name)).map((c) => ({ name: c.name, members: (c.members as unknown[]).length, meetings: (c.meetings as { status: string }[]).filter((m) => m.status === "held").length })),
    ...(party.key === "academic" ? { teacherMatrix: matrix } : {}),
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
            <a key={r.party.key} href={`#${r.party.key}`} className={`rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md ${SOFT[r.party.color].tile}`}>
              <span className={`grid h-11 w-11 place-items-center rounded-xl text-2xl ${SOFT[r.party.color].icon}`} aria-hidden>{r.party.icon}</span>
              <div className="mt-2 text-sm font-semibold leading-snug text-ink">{r.party.name}</div>
              <div className={`mt-1 text-xs ${SOFT[r.party.color].text}`}>{g ? <><span className="num text-lg font-bold">{g}</span> نواقص</> : "✓ مكتمل"}</div>
            </a>
          );
        })}
      </div>

      <div className="space-y-5">
        {reports.map((r) => {
          const g = gapCount(r);
          return (
            <section key={r.party.key} id={r.party.key} className="scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
              <div className={`flex items-center justify-between border-b px-5 py-3 ${SOFT[r.party.color].tile}`}>
                <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><span aria-hidden>{r.party.icon}</span>{r.party.name}</h2>
                <span className={`rounded-full bg-white px-3 py-1 text-sm ${SOFT[r.party.color].text}`}>{g ? `${g} نواقص` : "مكتمل"}</span>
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
                    <h3 className="mb-1 text-sm font-semibold text-brand-900">المؤشرات والشواهد المطلوبة</h3>
                    <p className="mb-2 text-[11px] text-muted">✓ مربوط · ◐ في المجلدات ويحتاج ربطا · ✕ غير موجود ويُطلب من الجهة</p>
                    <ul className="space-y-2 text-sm">
                      {r.indicators.map((i) => (
                        <li key={i.code} className={`rounded-lg px-3 py-2 ${needsFromParty(i) ? "bg-accent-50/60" : "bg-surface"}`}>
                          <div className="flex items-start justify-between gap-2">
                            <Link href={`/indicators/${byCode.get(i.code)!.id}?school=${school.id}`} className="hover:underline"><span className="num font-semibold">{i.code}</span> {i.text.length > 80 ? `${i.text.slice(0, 80)}…` : i.text}</Link>
                            <span className="flex shrink-0 flex-col items-end gap-1"><Badge tone={STRENGTH[i.strength].tone}>{STRENGTH[i.strength].label}</Badge>{i.external.map((e) => <span key={e} className="text-[11px] text-brand-700">🔗 {e}</span>)}</span>
                          </div>
                          {i.responsible && <p className="mt-1 text-[11px] text-muted">المسؤول: {i.responsible}</p>}
                          {i.items.length > 0 && (
                            <ul className="mt-1.5 flex flex-wrap gap-1">
                              {i.items.map((x) => (
                                <li key={x.item} className={`rounded-full border px-2 py-0.5 text-[11px] ${ITEM[x.state].cls}`} title={ITEM[x.state].label}>{ITEM[x.state].icon} {x.item}</li>
                              ))}
                            </ul>
                          )}
                          {i.practices.length > 0 && (
                            <details className="mt-1.5">
                              <summary className="cursor-pointer text-[11px] text-brand-700">ما يجب أن تُظهره الشواهد ({i.practices.length})</summary>
                              <ul className="mt-1 list-disc space-y-0.5 pr-5 text-xs leading-6 text-muted">{i.practices.map((p) => <li key={p}>{p}</li>)}</ul>
                            </details>
                          )}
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
                  {r.teacherMatrix && <TeacherView m={r.teacherMatrix} />}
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

const ITEM = {
  linked: { icon: "✓", label: "مربوط بالمؤشر", cls: "border-brand-100 bg-white text-brand-700" },
  drive: { icon: "◐", label: "موجود في المجلدات ويحتاج ربطا واعتمادا", cls: "border-amber-200 bg-amber-50 text-amber-800" },
  missing: { icon: "✕", label: "غير موجود: يُطلب من الجهة", cls: "border-accent-100 bg-white text-accent-600" },
} as const;

const SOFT: Record<string, { tile: string; icon: string; text: string }> = {
  rose: { tile: "bg-rose-50/70 border-rose-100", icon: "bg-rose-100", text: "text-rose-700" },
  violet: { tile: "bg-violet-50/70 border-violet-100", icon: "bg-violet-100", text: "text-violet-700" },
  sky: { tile: "bg-sky-50/70 border-sky-100", icon: "bg-sky-100", text: "text-sky-700" },
  amber: { tile: "bg-amber-50/70 border-amber-100", icon: "bg-amber-100", text: "text-amber-700" },
  emerald: { tile: "bg-emerald-50/70 border-emerald-100", icon: "bg-emerald-100", text: "text-emerald-700" },
  teal: { tile: "bg-brand-50 border-brand-100", icon: "bg-brand-100", text: "text-brand-700" },
  pink: { tile: "bg-accent-50 border-accent-100", icon: "bg-accent-100", text: "text-accent-600" },
};

function TeacherView({ m }: { m: TeacherMatrix }) {
  if (!m.rows.length) return null;
  const needs = teacherNeeds(m);
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-brand-900">مؤشرات المعلمات: من تنقصها شواهد</h3>
      <ul className="space-y-1.5 text-sm">
        {needs.map((n) => (
          <li key={n.code} className="rounded-lg bg-surface px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span><span className="num font-semibold">{n.code}</span> {n.label}</span>
              <Badge tone={n.general ? "bad" : "warn"}>{n.general ? "نقص عام" : <><span className="num">{n.lacking.length}</span> معلمات</>}</Badge>
            </div>
            {!n.general && <p className="mt-1 text-xs leading-6 text-muted">{n.lacking.join("، ")}</p>}
          </li>
        ))}
      </ul>
      <details className="rounded-lg border border-line">
        <summary className="cursor-pointer px-3 py-2 text-sm text-brand-700">جدول كل معلمة مقابل المؤشرات</summary>
        <div className="overflow-x-auto p-2">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="sticky right-0 bg-white px-2 py-1 text-right">المعلمة</th>
                {m.codes.map((c) => <th key={c} className="num px-1 py-1 font-medium text-muted" title={TEACHER_CODES[c]}>{c.slice(2)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {m.rows.map((r) => (
                <tr key={r.teacher}>
                  <td className="sticky right-0 whitespace-nowrap bg-white px-2 py-1">{r.teacher}</td>
                  {r.has.map((h, j) => <td key={j} className={`text-center ${h ? "text-brand-600" : "bg-accent-50 text-accent-600"}`} aria-label={h ? "يوجد" : "لا يوجد"}>{h ? "✓" : "✕"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
