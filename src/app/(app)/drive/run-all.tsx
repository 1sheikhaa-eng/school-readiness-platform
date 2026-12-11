"use client";
import { useState } from "react";
import { stepExtract, stepOcr, stepPropose, stepSocial, stepSyncRoot } from "./actions";

/** زر واحد: مزامنة كل المجلدات ← استخراج المحتوى ← اقتراح الشواهد */
export function RunAll({ roots }: { roots: { id: string; name: string }[] }) {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [k, setK] = useState(5);
  const [ocr, setOcr] = useState(true);
  const add = (m: string) => setLog((l) => [...l, m]);

  async function run() {
    setBusy(true);
    setLog([]);
    try {
      for (const r of roots) {
        add(`⏳ قراءة مجلد ${r.name}…`);
        add(`✓ ${r.name}: ${await stepSyncRoot(r.id)}`);
      }
      add("⏳ استيراد قناة تلجرام ومحادثات واتساب…");
      for (let i = 0; i < 30; i++) {
        const s = await stepSocial();
        s.log.forEach((m) => add(`✓ ${m}`));
        if (s.remaining === 0) break;
      }
      add("⏳ استخراج محتوى الملفات…");
      for (let i = 0; i < 200; i++) {
        const s = await stepExtract();
        setLog((l) => [...l.filter((x) => !x.startsWith("… ")), `… استُخرج دفعة، المتبقي ${s.remaining}`]);
        if (s.remaining === 0 || s.done === 0) break;
      }
      if (ocr) {
        add("⏳ قراءة الصور والملفات الممسوحة ضوئيا (قد يأخذ وقتا)…");
        for (let i = 0; i < 400; i++) {
          const s = await stepOcr();
          setLog((l) => [...l.filter((x) => !x.startsWith("… ق")), `… قُرئ ${s.done} في هذه الدفعة، المتبقي ${s.remaining}`]);
          if (s.remaining === 0 || s.done === 0) break;
        }
      }
      add("⏳ تحليل الملفات واقتراح أقوى الشواهد…");
      add(`✓ ${await stepPropose(k)}`);
      add("انتهى. راجعي الاقتراحات من صفحة المؤشرات واعتمدي المناسب.");
    } catch (e) {
      add(`✕ ${(e as Error).message}`);
    }
    setBusy(false);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={run} disabled={busy || roots.length === 0} className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          {busy ? "جار التشغيل… لا تغلقي الصفحة" : "تحميل الشواهد واقتراح الربط"}
        </button>
        <label className="flex items-center gap-1 text-xs text-muted">
          <input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)} /> قراءة الصور والممسوحة
        </label>
        <label className="text-xs text-muted">
          أقصى عدد شواهد للمؤشر{" "}
          <select value={k} onChange={(e) => setK(Number(e.target.value))} className="rounded border border-line px-2 py-1">
            {[3, 4, 5, 6, 8].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
      {log.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          {log.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
    </div>
  );
}
