"use client";
import { useState } from "react";

export function ShareMessage({ text, phone }: { text: string; phone?: string }) {
  const wa = phone ? phone.replace(/\D/g, "").replace(/^0(?=5)/, "966") : "";
  const [done, setDone] = useState(false);
  return (
    <div>
      <textarea readOnly value={text} rows={Math.min(14, text.split("\n").length + 1)} className="w-full rounded-lg border border-line bg-surface p-3 text-sm leading-7" />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}
          className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          {done ? "✓ تم النسخ" : "📋 نسخ الرسالة"}
        </button>
        <a href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          💬 إرسال عبر واتساب
        </a>
      </div>
    </div>
  );
}
