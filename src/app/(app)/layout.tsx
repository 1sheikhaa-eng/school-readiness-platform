import Link from "next/link";
import { signOut } from "../login/actions";
import { APPROVERS, hasAnyScope, hasRole, MANAGERS, REVIEWERS, requireUser, type Role } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";

const INTERNAL: Role[] = [...REVIEWERS, "team_member", "teacher", "advisor"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items: { href: string; label: string; show: boolean }[] = [
    { href: "/dashboard", label: "لوحة القيادة", show: hasAnyScope(user, [...REVIEWERS, "advisor"]) },
    { href: "/review", label: "مراجعة الشواهد واعتمادها", show: hasAnyScope(user, REVIEWERS) },
    { href: "/indicators", label: "المؤشرات وبطاقات التحكيم", show: hasAnyScope(user, INTERNAL) },
    { href: "/evidence", label: "الشواهد والوثائق", show: hasAnyScope(user, INTERNAL) },
    { href: "/admin-file", label: "الملف الإداري واللجان", show: hasAnyScope(user, INTERNAL) },
    { href: "/gaps", label: "الفجوات", show: hasAnyScope(user, INTERNAL) },
    { href: "/tasks", label: "المهام", show: hasAnyScope(user, INTERNAL) },
    { href: "/standards", label: "مكتبة المعايير", show: hasAnyScope(user, INTERNAL) },
    { href: "/drive", label: "ربط Google Drive", show: hasRole(user, [...MANAGERS, "tech_admin"]) },
    { href: "/settings", label: "الهيكل والمستخدمون", show: hasRole(user, [...MANAGERS, "tech_admin"]) },
    { href: "/audit", label: "السجل الرقابي", show: hasRole(user, APPROVERS) },
    { href: "/evaluator", label: hasAnyScope(user, ["external_evaluator"]) ? "ملف المدرسة" : "معاينة بوابة المقيّم الخارجي", show: hasAnyScope(user, ["external_evaluator", ...MANAGERS, "school_principal"]) },
    { href: "/account", label: "حسابي", show: true },
  ];
  const roles = [...new Set(user.assignments.map((a) => ROLE_LABELS[a.role]))].join("، ");
  return (
    <div className="min-h-screen lg:flex">
      <nav aria-label="القائمة الرئيسة" className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-l">
        <div className="p-5">
          <Link href="/" className="block text-lg font-bold leading-snug text-brand-900">منصة الجاهزية<br />للاعتماد المدرسي</Link>
          <p className="mt-2 text-xs text-muted">{user.fullName}<br />{roles || "لا توجد أدوار مسندة"}</p>
        </div>
        <ul className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible">
          {items.filter((i) => i.show).map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="block whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-brand-50">{i.label}</Link>
            </li>
          ))}
          <li>
            <form action={signOut}>
              <button className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-right text-sm text-muted hover:bg-brand-50">تسجيل الخروج</button>
            </form>
          </li>
        </ul>
      </nav>
      <main className="min-w-0 flex-1 p-4 lg:p-8">{children}</main>
    </div>
  );
}
