export default function SetupRequired() {
  return (
    <main className="mx-auto max-w-xl p-10">
      <h1 className="text-xl font-bold text-brand-900">المنصة تحتاج إعدادا أوليا</h1>
      <p className="mt-3 text-sm text-muted">
        لم تُضبط متغيرات الاتصال بقاعدة البيانات. راجعي دليل الإعداد في المستودع (docs/setup.md) لإضافة
        NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
      </p>
    </main>
  );
}
