import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

/**
 * عميل الخدمة (يتجاوز RLS). يُستخدم فقط في عامل مزامنة Drive وفي عمليات الخادم
 * بعد التحقق الصريح من صلاحية المستخدم. لا يُستورد في أي مكوّن عميل.
 */
export function supabaseAdmin() {
  // يُقبل أول مفتاح صالح الشكل؛ القيم النصية الأخرى (مثل نص تعليمات بقي في المتغير) تُتجاهل
  const key = [process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_SECRET_KEY]
    .map((v) => v?.trim())
    .find((v) => !!v && /^(sb_secret_|eyJ)/.test(v));
  if (!key) throw new Error("SUPABASE_SECRET_KEY غير مضبوط");
  return createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}
