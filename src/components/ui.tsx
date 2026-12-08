import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-brand-900 lg:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, children, className = "", aside }: { title?: ReactNode; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-line bg-white p-5 shadow-sm ${className}`}>
      {title && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-brand-900">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  good: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warn: "bg-amber-50 text-amber-900 border-amber-200",
  bad: "bg-rose-50 text-rose-800 border-rose-200",
  info: "bg-brand-50 text-brand-700 border-brand-100",
} as const;
export type Tone = keyof typeof TONES;
const ICON: Record<Tone, string> = { neutral: "•", good: "✓", warn: "!", bad: "✕", info: "i" };

/** شارة حالة: اللون مع رمز ونص (لا يُعتمد على اللون وحده) */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      <span aria-hidden>{ICON[tone]}</span>
      {children}
    </span>
  );
}

const STAT_ACCENT: Record<Tone, string> = {
  neutral: "bg-brand-100 text-brand-700",
  info: "bg-sky-100 text-sky-700",
  good: "bg-emerald-100 text-emerald-700",
  warn: "bg-amber-100 text-amber-700",
  bad: "bg-accent-100 text-accent-600",
};
const STAT_BAR: Record<Tone, string> = { neutral: "bg-brand-200", info: "bg-sky-200", good: "bg-emerald-200", warn: "bg-amber-200", bad: "bg-accent-100" };

export function Stat({ label, value, hint, tone = "neutral", href, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; href?: string; icon?: string }) {
  const body = (
    <div className="relative h-full overflow-hidden rounded-2xl border border-line bg-white p-4 shadow-sm transition hover:shadow-md">
      <div className={`absolute inset-x-0 top-0 h-1 ${STAT_BAR[tone]}`} />
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs text-muted">{label}</div>
        {icon && <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${STAT_ACCENT[tone]} text-lg`} aria-hidden>{icon}</span>}
      </div>
      <div className="num mt-1 text-right text-2xl font-bold text-brand-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

export function pct(v: number | null | undefined) {
  return v === null || v === undefined ? "—" : `${v}%`;
}

export function scoreTone(v: number | null | undefined): Tone {
  if (v === null || v === undefined) return "neutral";
  if (v >= 75) return "good";
  if (v >= 50) return "warn";
  return "bad";
}

export function ScoreBar({ value, label }: { value: number | null; label?: string }) {
  const tone = scoreTone(value);
  const color = tone === "good" ? "bg-emerald-500" : tone === "warn" ? "bg-amber-500" : tone === "bad" ? "bg-rose-500" : "bg-slate-300";
  return (
    <div className="w-full" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined} aria-label={label}>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full ${color}`} style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">{children}</div>;
}

export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}>{children}</div>;
}

export const btn =
  "inline-flex items-center justify-center gap-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-surface";
export const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-brand-600";
export const labelCls = "mb-1 block text-xs font-medium text-muted";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function SchoolPicker({ schools, current, basePath, extra = {} }: { schools: { id: string; name_ar: string }[]; current?: string; basePath: string; extra?: Record<string, string> }) {
  if (schools.length <= 1) return null;
  return (
    <nav aria-label="اختيار المدرسة" className="flex flex-wrap gap-2">
      {schools.map((s) => (
        <Link
          key={s.id}
          href={{ pathname: basePath, query: { ...extra, school: s.id } }}
          className={`rounded-full border px-3 py-1 text-sm ${s.id === current ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white"}`}
          aria-current={s.id === current ? "page" : undefined}
        >
          {s.name_ar}
        </Link>
      ))}
    </nav>
  );
}
