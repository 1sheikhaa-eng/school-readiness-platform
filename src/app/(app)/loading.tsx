export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="جارٍ التحميل">
      <div className="mb-6 h-28 rounded-3xl bg-brand-50" />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-24 rounded-2xl bg-white shadow-sm" />)}
      </div>
      <div className="h-64 rounded-2xl bg-white shadow-sm" />
    </div>
  );
}
