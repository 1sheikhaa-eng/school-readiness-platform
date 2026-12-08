import Link from "next/link";
import { signOut } from "../login/actions";
import { APPROVERS, hasAnyScope, hasRole, MANAGERS, REVIEWERS, requireUser, type Role } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";

const INTERNAL: Role[] = [...REVIEWERS, "team_member", "teacher", "advisor"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items: { href: string; label: string; icon: string; show: boolean }[] = [
    { href: "/dashboard", label: "لوحة القيادة", icon: "📊", show: hasAnyScope(user, [...REVIEWERS, "advisor"]) },
    { href: "/followup", label: "النواقص حسب الجهة", icon: "📣", show: hasAnyScope(user, REVIEWERS) },
    { href: "/review", label: "مراجعة الشواهد واعتمادها", icon: "✅", show: hasAnyScope(user, REVIEWERS) },
    { href: "/indicators", label: "المؤشرات وبطاقات التحكيم", icon: "🎯", show: hasAnyScope(user, INTERNAL) },
    { href: "/evidence", label: "الشواهد والوثائق", icon: "🗂️", show: hasAnyScope(user, INTERNAL) },
    { href: "/admin-file", label: "الملف الإداري واللجان", icon: "👥", show: hasAnyScope(user, INTERNAL) },
    { href: "/gaps", label: "الفجوات", icon: "🧩", show: hasAnyScope(user, INTERNAL) },
    { href: "/tasks", label: "المهام", icon: "📝", show: hasAnyScope(user, INTERNAL) },
    { href: "/standards", label: "مكتبة المعايير", icon: "📘", show: hasAnyScope(user, INTERNAL) },
    { href: "/drive", label: "ربط Google Drive", icon: "☁️", show: hasRole(user, [...MANAGERS, "tech_admin"]) },
    { href: "/settings", label: "الهيكل والمستخدمون", icon: "⚙️", show: hasRole(user, [...MANAGERS, "tech_admin"]) },
    { href: "/audit", label: "السجل الرقابي", icon: "🔒", show: hasRole(user, APPROVERS) },
    { href: "/evaluator", label: hasAnyScope(user, ["external_evaluator"]) ? "ملف المدرسة" : "بوابة المقيّم الخارجي", icon: "🏅", show: hasAnyScope(user, ["external_evaluator", ...MANAGERS, "school_principal"]) },
    { href: "/account", label: "حسابي", icon: "👤", show: true },
  ];  const roles = [...new Set(user.assignments.map((a) => ROLE_LABELS[a.role]))].join("، ");
  return (
    <div className="min-h-screen lg:flex">
      <nav aria-label="القائمة الرئيسة" className="no-print bg-gradient-to-b from-brand-900 via-brand-700 to-teal-700 text-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto">
        <div className="p-5">
          <Link href="/" className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15 text-2xl" aria-hidden>🎓</span>
            <span className="text-base font-bold leading-snug">منصة الجاهزية<br />للاعتماد المدرسي</span>
          </Link>
          <p className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-xs leading-5 text-white/85">{user.fullName}<br />{roles || "لا توجد أدوار مسندة"}</p>
        </div>
        <ul className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible">
          {items.filter((i) => i.show).map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm text-white/90 transition hover:bg-white/15 hover:text-white">
                <span aria-hidden className="text-base">{i.icon}</span>{i.label}
              </Link>
            </li>
          ))}
          <li>
            <form action={signOut}>
              <button className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-right text-sm text-white/70 hover:bg-white/15"><span aria-hidden>↩️</span>تسجيل الخروج</button>
            </form>
          </li>
        </ul>
        <div className="hidden px-5 pb-5 lg:block">
          <a href="https://www.vision2030.gov.sa/ar/" target="_blank" rel="noopener noreferrer" className="block rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs text-white/80 hover:bg-white/10">
            🇸🇦 متسقة مع مستهدفات رؤية المملكة 2030 في تنمية القدرات البشرية
          </a>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-4 lg:p-8">{children}</main>
    </div>
  );
}
