import Image from "next/image";
import { VisionStrip } from "@/components/vision";
import Link from "next/link";
import { signOut } from "../login/actions";
import { APPROVERS, hasAnyScope, hasRole, MANAGERS, REVIEWERS, requireUser, type Role } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/labels";

const INTERNAL: Role[] = [...REVIEWERS, "team_member", "teacher", "advisor"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items: { href: string; label: string; icon: string; show: boolean }[] = [
    { href: "/dashboard", label: "لوحة القيادة", icon: "📊", show: hasAnyScope(user, [...REVIEWERS, "advisor"]) },
    { href: "/action", label: "محلل النواقص والإنجاز", icon: "🛠️", show: hasAnyScope(user, REVIEWERS) },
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
      <nav aria-label="القائمة الرئيسة" className="no-print border-b border-line bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-l">
        <div className="p-5">
          <Link href="/" className="block">
            <Image src="/logo.png" alt="شعار متوسطة وثانوية الأبناء بكلية الملك عبدالعزيز الحربية" width={640} height={346} priority unoptimized className="mx-auto h-auto w-44" />
            <span className="mt-2 block text-center text-sm font-bold text-brand-900">منصة الجاهزية للاعتماد المدرسي</span>
          </Link>
          <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-center text-xs leading-5 text-muted">{user.fullName}<br />{roles || "لا توجد أدوار مسندة"}</p>
        </div>
        <ul className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible">
          {items.filter((i) => i.show).map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm text-ink transition hover:bg-brand-50 hover:text-brand-700">
                <span aria-hidden className="text-base">{i.icon}</span>{i.label}
              </Link>
            </li>
          ))}
          <li>
            <form action={signOut}>
              <button className="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-right text-sm text-muted hover:bg-brand-50"><span aria-hidden>↩️</span>تسجيل الخروج</button>
            </form>
          </li>
        </ul>
        <div className="hidden px-5 pb-5 lg:block">
          <a href="https://www.vision2030.gov.sa/ar/" target="_blank" rel="noopener noreferrer" className="block rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs text-brand-700 hover:bg-brand-100">
            🇸🇦 متسقة مع مستهدفات رؤية المملكة 2030 في تنمية القدرات البشرية
          </a>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-4 lg:p-8">{children}<footer className="no-print mt-10"><VisionStrip /></footer></main>
    </div>
  );
}
