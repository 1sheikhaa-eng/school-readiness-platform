import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

/**
 * عميل الخدمة (يتجاوز RLS). يُستخدم فقط في عامل مزامنة Drive وفي عمليات الخادم
 * بعد التحقق الصريح من صلاحية المستخدم. لا يُستورد في أي مكوّن عميل.
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY غير مضبوط");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
