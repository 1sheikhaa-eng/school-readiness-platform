import Image from "next/image";
import { requireUser } from "@/lib/auth";
import { fetchDocBytes } from "@/lib/social/bytes";
import { officeToHtml, textToHtml, viewKind } from "@/lib/drive/preview";
import { driveFor, loadViewDoc } from "@/lib/drive/view-access";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { NoSave } from "./no-save";
import { PdfCanvas } from "./pdf-canvas";

export const maxDuration = 60;
export const metadata = { robots: { index: false } };

async function storedText(docId: string) {
  const { data } = await supabaseAdmin().from("documents").select("version:document_versions!documents_current_version_fk(page_texts)").eq("id", docId).maybeSingle();
  return ((data?.version as unknown as { page_texts: string[] } | null)?.page_texts ?? []).filter((p) => p.trim());
}

/** استعراض الشاهد في تبويب مستقل دون تنزيله: PDF يُرسم صفحات، وWord وExcel يُعرضان صفحة قراءة */
export default async function ViewDocument({ params }: { params: Promise<{ docId: string }> }) {
  const { docId } = await params;
  const me = await requireUser();
  const r = await loadViewDoc(me, docId);
  if ("error" in r) return <Shell title="غير متاح"><p className="text-center">{r.error === "غير مصرح" ? "لا تملك صلاحية استعراض هذا الملف." : r.error}</p></Shell>;
  const { doc } = r;
  const kind = viewKind(doc.mime_type);
  const src = `/api/evidence/file/${doc.id}`;

  let html: string | null = null;
  if (kind === "html") {
    try {
      html = await officeToHtml(await fetchDocBytes(driveFor(doc), doc.drive_file_id, doc.mime_type), doc.mime_type);
    } catch (e) {
      console.error("preview conversion failed", doc.id, e);
    }
  }
  if ((kind === "html" && !html) || kind === "text") {
    const pages = await storedText(doc.id);
    html = pages.length ? textToHtml(pages) : null;
  }

  return (
    <Shell title={doc.name}>
      {kind === "pdf" && <PdfCanvas src={src} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {kind === "image" && <img src={src} alt={doc.name} draggable={false} className="mx-auto max-h-[85vh] rounded-lg bg-white shadow" />}
      {(kind === "html" || kind === "text") && (html
        ? <article className="doc-view rounded-lg bg-white p-6 shadow" dangerouslySetInnerHTML={{ __html: html }} />
        : <p className="rounded-lg bg-amber-50 p-4 text-center text-amber-900">لا يمكن استعراض هذا النوع من الملفات هنا. الملف الأصلي محفوظ لدى المدرسة ويمكن طلبه أثناء الزيارة.</p>)}
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div dir="rtl" className="view-only min-h-screen bg-surface">
      <NoSave />
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-white/95 px-4 py-2 backdrop-blur">
        <Image src="/logo.png" alt="شعار المدرسة" width={640} height={346} unoptimized className="h-auto w-20" />
        <h1 className="flex-1 truncate text-sm font-semibold text-brand-900">{title}</h1>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-800">للاستعراض فقط</span>
      </header>
      <main className="mx-auto max-w-5xl p-4">{children}</main>
    </div>
  );
}
