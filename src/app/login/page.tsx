import { LoginForm } from "./form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-brand-900">منصة الجاهزية للاعتماد المدرسي</h1>
        <p className="mb-6 mt-1 text-sm text-muted">الدخول مقصور على الحسابات المصرح لها من إدارة المجمع.</p>
        <LoginForm next={next ?? "/"} />
      </div>
    </main>
  );
}
