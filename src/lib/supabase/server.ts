import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabasePublicKey, supabaseUrl } from "./env";

/** عميل بجلسة المستخدم: كل الاستعلامات تخضع لسياسات RLS */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabasePublicKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // يُستدعى من مكوّن خادم: يتولى proxy.ts تحديث الجلسة
        }
      },
    },
  });
}
