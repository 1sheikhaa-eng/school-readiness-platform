"use client";
import { useEffect, useRef, useState } from "react";

/** يرسم صفحات PDF داخل الصفحة (لا يفتح عارض المتصفح ولا ينزل الملف، ويعمل على الجوال) */
export function PdfCanvas({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ done: number; total: number; error?: string }>({ done: 0, total: 0 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(src, { credentials: "same-origin" });
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("pdf")) throw new Error("تعذر جلب الملف");
        const { getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
        if (cancelled) return;
        setState({ done: 0, total: pdf.numPages });
        const width = Math.min(box.current?.clientWidth ?? 900, 1100);
        for (let i = 1; i <= pdf.numPages && !cancelled; i++) {
          const page = await pdf.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 2);
          const vp = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width;
          canvas.height = vp.height;
          canvas.style.width = "100%";
          canvas.className = "mb-4 rounded-lg bg-white shadow";
          canvas.setAttribute("aria-label", `صفحة ${i}`);
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp, canvas } as Parameters<typeof page.render>[0]).promise;
          box.current?.appendChild(canvas);
          setState((s) => ({ ...s, done: i }));
        }
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, error: (e as Error).message || "تعذر عرض الملف" }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <div>
      {state.error ? <p className="rounded-lg bg-rose-50 p-4 text-center text-rose-800">تعذر عرض الملف الآن. حاول بعد قليل.</p>
        : state.done < state.total || !state.total ? <p className="mb-3 text-center text-sm text-muted">جار تحميل الصفحات… {state.total ? `${state.done} من ${state.total}` : ""}</p> : null}
      <div ref={box} />
    </div>
  );
}
