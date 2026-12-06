import { Card, Empty, Notice, PageHeader } from "@/components/ui";
import { APPROVERS, hasRole, requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";

const TABLES: Record<string, string> = {
  assessments: "الأحكام", evidence_links: "الشواهد", gaps: "الفجوات", tasks: "المهام", role_assignments: "الأدوار",
  standard_nodes: "المعايير", standards_frameworks: "إصدارات المعايير", documents: "الوثائق", drive_roots: "مجلدات Drive",
  schools: "المدارس", indicator_requirements: "متطلبات الإثبات", scoring_configs: "إعدادات الأوزان",
};

function diff(o: Record<string, unknown> | null, n: Record<string, unknown> | null) {
  if (!o || !n) return [];
  return Object.keys(n).filter((k) => !["updated_at", "last_seen_at", "change_reason"].includes(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])).map((k) => ({ k, o: o[k], n: n[k] }));
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser();
  if (!hasRole(me, APPROVERS)) return <Notice tone="warn">السجل الرقابي متاح للمديرة ومسؤولة التقويم على مستوى المجمع.</Notice>;
  const sp = await searchParams;
  const db = await supabaseServer();
  let q = db.from("audit_log").select("*").order("at", { ascending: false }).limit(200);
  if (sp.table) q = q.eq("table_name", sp.table);
  const { data: rows } = await q;
  const actors = [...new Set((rows ?? []).map((r) => r.actor_id).filter(Boolean))];
  const { data: people } = actors.length ? await db.from("profiles").select("id, full_name, email").in("id", actors) : { data: [] };
  return (
    <>
      <PageHeader title="السجل الرقابي" subtitle="كل عملية: المستخدم والتاريخ والعملية والقيمة السابقة والجديدة وسبب التغيير. السجل غير قابل للتعديل أو الحذف." />
      <form className="mb-4 flex gap-2"><select name="table" defaultValue={sp.table ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">كل الجداول</option>{Object.entries(TABLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="rounded-lg border border-line px-3 text-sm">تصفية</button></form>
      <Card>
        {rows?.length ? (
          <ul className="divide-y divide-line text-sm">
            {rows.map((r) => {
              const ch = diff(r.old_values, r.new_values);
              const who = r.actor_id ? (people?.find((p) => p.id === r.actor_id)?.full_name || people?.find((p) => p.id === r.actor_id)?.email) : "النظام (مزامنة آلية)";
              return (
                <li key={r.id} className="py-2">
                  <div className="flex flex-wrap gap-2 text-xs text-muted"><span className="num">{new Date(r.at).toLocaleString("ar-SA")}</span><span>{who}</span><span>{TABLES[r.table_name] ?? r.table_name}</span><span>{{ insert: "إضافة", update: "تعديل", delete: "حذف" }[r.action as string]}</span></div>
                  {r.reason && <div className="text-xs">السبب: {r.reason}</div>}
                  {ch.length > 0 && <ul className="mt-1 text-xs">{ch.slice(0, 8).map((c) => <li key={c.k}><code>{c.k}</code>: <span className="text-rose-700 line-through">{JSON.stringify(c.o)}</span> ← <span className="text-emerald-700">{JSON.stringify(c.n)}</span></li>)}</ul>}
                </li>
              );
            })}
          </ul>
        ) : <Empty>لا توجد عمليات مسجلة.</Empty>}
      </Card>
    </>
  );
}
