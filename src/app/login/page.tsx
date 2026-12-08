import Image from "next/image";
import { LoginForm } from "./form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-8 shadow-sm">
        <Image src="/logo.png" alt="شعار متوسطة وثانوية الأبناء بكلية الملك عبدالعزيز الحربية" width={640} height={346} priority unoptimized className="mx-auto mb-4 h-auto w-56" />
        <h1 className="text-center text-xl font-bold text-brand-900">منصة الجاهزية للاعتماد المدرسي</h1>
        <p className="mb-6 mt-1 text-sm text-muted">الدخول مقصور على الحسابات المصرح لها من إدارة المجمع.</p>
        <LoginForm next={next ?? "/"} />
      </div>
    </main>
  );
}
