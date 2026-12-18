/** رسالة واضحة إذا لم يُشغل تحديث قاعدة البيانات بعد، أو رفضته قواعد الصلاحيات */
export function dbError(e: { code?: string; message: string }): string {
  if (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/.test(e.message)) {
    return "شغّلي ملف «تحديث قاعدة البيانات 8» في Supabase أولا";
  }
  if (e.code === "42501" || /row-level security/.test(e.message)) return "لا تملكين صلاحية هذا الإجراء";
  if (e.code === "23514") return "الرابط يجب أن يبدأ بـ https://";
  return e.message;
}
