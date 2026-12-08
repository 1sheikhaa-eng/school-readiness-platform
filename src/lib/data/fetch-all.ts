/**
 * يجلب كل الصفوف متجاوزا حد الألف صف في الطلب الواحد، بطلبات متوازية بدل المتتابعة.
 * build(from, to) يعيد الاستعلام نفسه بنطاق؛ وbuildCount يعيد الاستعلام بالعدّ فقط.
 */
type Res<T> = PromiseLike<{ data: T[] | null; count?: number | null; error?: { message: string } | null }>;
export async function fetchAll<T>(count: () => Res<unknown>, build: (from: number, to: number) => Res<T>, size = 1000): Promise<T[]> {
  const { count: n } = await count();
  const total = n ?? 0;
  if (!total) return [];
  const pages = Math.ceil(total / size);
  const parts = await Promise.all(Array.from({ length: pages }, (_, i) => build(i * size, i * size + size - 1)));
  return parts.flatMap((p) => p.data ?? []);
}
