"use client";
import { useState, useTransition } from "react";
import { approveMany, rejectMany, setClass } from "./actions";

export interface ReviewItem {
  id: string;
  docId: string;
  name: string;
  path: string;
  mime: string;
  why: string;
  classification: string;
  status: string;
  words: number;
}
export interface ReviewGroup {
  nodeId: string;
  label: string;
  items: ReviewItem[];
}

const CLASSES: [string, string][] = [
  ["primary_strong", "أساسي قوي"],
  ["supporting", "داعم"],
  ["partially_accepted", "مقبول جزئيا"],
  ["needs_completion", "يحتاج استكمال"],
];

export function ReviewList({ groups }: { groups: ReviewGroup[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = groups.flatMap((g) => g.items).filter((i) => !gone.has(i.id));

  const run = (kind: "approve" | "reject", ids: string[]) =>
    start(async () => {
      if (!ids.length) return;
      const r = kind === "approve" ? await approveMany(ids) : await rejectMany(ids, "غير مناسب لهذا المؤشر");
      setGone((g) => new Set([...g, ...ids]));
      setSel(new Set());
      setMsg(`${kind === "approve" ? "اعتُمد" : "استُبعد"} ${r.ok} شاهدا${r.errors.length ? ` · ملاحظات: ${r.errors.join(" | ")}` : ""}`);
    });

  return (
    <div>
      <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/95 p-3 shadow-sm">
        <span className="text-sm">المحدد: <b className="num">{sel.size}</b> من <span className="num">{all.length}</span></span>
        <button disabled={pending} onClick={() => setSel(new Set(all.map((i) => i.id)))} className="rounded-lg border border-line px-3 py-1.5 text-sm">تحديد الكل</button>
        <button disabled={pending || !sel.size} onClick={() => run("approve", [...sel])} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">✓ اعتماد المحدد</button>
        <button disabled={pending || !sel.size} onClick={() => run("reject", [...sel])} className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">✕ استبعاد المحدد</button>
        {pending && <span className="text-sm text-muted">جار التنفيذ…</span>}
        {msg && <span className="text-sm text-emerald-700">{msg}</span>}
      </div>
      <div className="space-y-6">
        {groups.map((g) => {
          const items = g.items.filter((i) => !gone.has(i.id));
          if (!items.length) return null;
          return (
            <section key={g.nodeId} className="rounded-xl border border-line bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-brand-900">{g.label}</h2>
                <button disabled={pending} onClick={() => run("approve", items.map((i) => i.id))} className="rounded-lg border border-emerald-600 px-3 py-1 text-xs text-emerald-700">اعتماد كل شواهد هذا المؤشر ({items.length})</button>
              </div>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((i) => (
                  <li key={i.id} className={`flex gap-3 rounded-lg border p-2 ${sel.has(i.id) ? "border-brand-600 bg-brand-50" : "border-line"}`}>
                    <input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} className="mt-1" aria-label="تحديد" />
                    <a href={`/api/evidence/file/${i.docId}`} target="_blank" rel="noreferrer" className="shrink-0">
                      {i.mime.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/evidence/file/${i.docId}?thumb=1`} alt="" loading="lazy" className="h-20 w-20 rounded object-cover" />
                      ) : (
                        <div className="flex h-20 w-20 items-center justify-center rounded bg-slate-100 text-xs text-muted">{i.mime.includes("pdf") ? "PDF" : i.mime.includes("google-apps") ? "Google" : "ملف"}</div>
                      )}
                    </a>
                    <div className="min-w-0 flex-1 text-xs">
                      <a href={`/api/evidence/file/${i.docId}`} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium text-brand-700 underline">{i.name}</a>
                      <div className="truncate text-muted">{i.path}</div>
                      <div className="mt-1 line-clamp-3 text-slate-600">{i.why.replace(/^(اقتراح آلي|مبررات الاختيار): /, "")}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <select defaultValue={i.classification} onChange={(e) => start(async () => { const err = await setClass(i.id, e.target.value); if (err) setMsg(err); })} className="rounded border border-line px-1 py-0.5">
                          {CLASSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                        <button disabled={pending} onClick={() => run("approve", [i.id])} className="text-emerald-700 underline">اعتماد</button>
                        <button disabled={pending} onClick={() => run("reject", [i.id])} className="text-rose-700 underline">استبعاد</button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
