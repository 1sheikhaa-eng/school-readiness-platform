import { HCDP_GOALS, VISION_URL } from "@/lib/vision";

/** شريط الرؤية: يربط عمل المدرسة برؤية المملكة 2030 وبرنامج تنمية القدرات البشرية */
export function VisionStrip() {
  return (
    <a href={VISION_URL} target="_blank" rel="noopener noreferrer" className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm text-ink hover:bg-brand-50">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-xl" aria-hidden>🇸🇦</span>
      <span className="flex-1">
        <b className="text-brand-900">نستلهم عملنا من رؤية المملكة 2030</b>
        <span className="block text-xs text-muted">وبرنامج تنمية القدرات البشرية: تعزيز مخرجات التعليم، وغرس القيم الوطنية، وتكافؤ الفرص، وبناء رحلة تعليمية متكاملة.</span>
      </span>
      <span className="text-xs text-brand-700">رؤية 2030 ↗</span>
    </a>
  );
}

/** مواءمة المؤشرات مع أهداف البرنامج، مع عدد الشواهد المعتمدة لكل هدف */
export function VisionAlignment({ approvedByCode }: { approvedByCode: Map<string, number> }) {
  return (
    <section className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-50 via-white to-accent-50 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-brand-900">🇸🇦 الانسجام مع رؤية المملكة 2030</h2>
          <p className="mt-1 text-sm text-muted">تسعى المدرسة إلى أن تكون ممارساتها ترجمة لأهداف برنامج تنمية القدرات البشرية، أحد برامج تحقيق الرؤية. يقابل كل هدف مؤشراته في التقويم المدرسي وشواهده المعتمدة.</p>
        </div>
        <a href={VISION_URL} target="_blank" rel="noopener noreferrer" className="rounded-full border border-brand-100 bg-white px-4 py-1.5 text-sm text-brand-700 hover:bg-brand-50">موقع رؤية 2030 ↗</a>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {HCDP_GOALS.map((g) => {
          const n = g.codes.reduce((a, c) => a + (approvedByCode.get(c) ?? 0), 0);
          return (
            <div key={g.goal} className="rounded-xl border border-line bg-white p-3">
              <div className="flex items-start gap-2">
                <span className="text-xl" aria-hidden>{g.icon}</span>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-ink">{g.goal}</div>
                  <div className="mt-1 text-[11px] text-muted">المؤشرات: <span className="num">{g.codes.join("، ")}</span></div>
                </div>
                <span className={`num rounded-full px-2 py-0.5 text-xs ${n ? "bg-brand-50 text-brand-700" : "bg-surface text-muted"}`}>{n} شاهد</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
