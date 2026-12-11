import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { driveForRefreshToken } from "../drive/google";
import { detectLanguage, normalizeText, sha256, simhash } from "../text/normalize";
import { driveRange, zipEntries } from "./bytes";
import { parseTelegramPage, type TgPost } from "./telegram";
import { fileKey, MEDIA_KIND, MIME, parseWhatsApp, type WaMessage } from "./whatsapp";
import { baseName, readEntry } from "./zip";

/** يُستورد ما بعد بداية العام الدراسي 1448 فقط (عودة الإداريات 11 أغسطس 2026) */
export const SINCE = "2026-08-01";

type Src = { id: string; kind: "telegram" | "whatsapp"; ref: string; title: string | null; state: Record<string, unknown>; root_id: string };
type Root = { id: string; school_id: string | null; enc: string };

const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);
const firstLine = (t: string) => t.split("\n").map((x) => x.trim()).find((x) => x.length > 3) ?? "";

async function insertDocs(db: SupabaseClient, rows: Record<string, unknown>[]) {
  for (let i = 0; i < rows.length; i += 300) {
    const { error } = await db.from("documents").upsert(rows.slice(i, i + 300), { onConflict: "root_id,drive_file_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
}

/** نسخة نصية لوثائق النصوص (منشور أو يوم محادثة) دون حاجة إلى استخراج */
async function attachText(db: SupabaseClient, rootId: string, texts: Map<string, { text: string; at: string | null }>) {
  const ids = [...texts.keys()];
  for (let i = 0; i < ids.length; i += 200) {
    const { data: docs } = await db.from("documents").select("id, drive_file_id, name").eq("root_id", rootId).in("drive_file_id", ids.slice(i, i + 200)).is("current_version_id", null);
    if (!docs?.length) continue;
    const vers = docs.map((d) => {
      const { text, at } = texts.get(d.drive_file_id as string)!;
      const norm = normalizeText(`${d.name} ${text}`);
      return {
        document_id: d.id, drive_modified_at: at, content_hash: sha256(normalizeText(text)), simhash: simhash(text),
        page_texts: [text], page_count: 1, word_count: norm ? norm.split(" ").length : 0, language: detectLanguage(text),
        extraction_method: "social:text", extraction_confidence: 1, search_text: norm.slice(0, 500_000),
      };
    });
    const { data: made, error } = await db.from("document_versions").insert(vers).select("id, document_id");
    if (error) throw new Error(error.message);
    for (const v of made ?? []) await db.from("documents").update({ current_version_id: v.id, status: "extracted", status_detail: null }).eq("id", v.document_id);
  }
}

/* ------------------------------- تلجرام ------------------------------- */
const TRIVIAL = /^(خروج الطالبات|انصراف الطالبات|موعد الخروج)/;

async function importTelegram(db: SupabaseClient, src: Src, root: Root, deadline: number) {
  const ch = src.ref;
  const st = { minId: 0, maxId: 0, complete: false, posts: 0, photos: 0, ...(src.state as object) } as { minId: number; maxId: number; complete: boolean; posts: number; photos: number };
  let before: number | null = st.complete ? null : st.minId || null;
  let topMax = st.maxId;
  while (Date.now() < deadline) {
    const r = await fetch(`https://t.me/s/${ch}${before ? `?before=${before}` : ""}`, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "ar" } });
    if (!r.ok) throw new Error(`تعذر فتح قناة تلجرام (HTTP ${r.status})`);
    const page = parseTelegramPage(await r.text());
    if (!page.posts.length) { st.complete = true; break; }
    const fresh = page.posts.filter((p) => p.date.slice(0, 10) >= SINCE && (!st.complete || p.id > st.maxId));
    await savePosts(db, root, ch, fresh, st);
    topMax = Math.max(topMax, ...page.posts.map((p) => p.id));
    const oldest = page.posts.reduce((a, p) => (p.id < a.id ? p : a));
    st.minId = st.minId ? Math.min(st.minId, oldest.id) : oldest.id;
    if (oldest.date.slice(0, 10) < SINCE || (st.complete && oldest.id <= st.maxId) || !page.before || page.before >= (before ?? Infinity)) {
      st.complete = true;
      break;
    }
    before = page.before;
  }
  if (st.complete) st.maxId = topMax;
  return { done: st.complete, state: st, summary: `${st.posts} منشورا و${st.photos} صورة` };
}

async function savePosts(db: SupabaseClient, root: Root, ch: string, posts: TgPost[], st: { posts: number; photos: number }) {
  const rows: Record<string, unknown>[] = [];
  const texts = new Map<string, { text: string; at: string | null }>();
  for (const p of posts) {
    const day = p.date.slice(0, 10);
    const words = p.text.split(/\s+/).filter(Boolean).length;
    const title = firstLine(p.text);
    const base = { root_id: root.id, school_id: root.school_id, folder_path: `قناة تلجرام المدرسة/${day}`, drive_modified_at: p.date || null, drive_created_at: p.date || null, last_seen_at: new Date().toISOString() };
    const meaningful = (words >= 6 && !TRIVIAL.test(p.text)) || p.files.length > 0;
    if (meaningful) {
      const id = `tg:${p.post}`;
      const body = [p.text, ...p.files.map((f) => `ملف مرفق: ${f}`)].filter(Boolean).join("\n");
      rows.push({ ...base, drive_file_id: id, name: short(title || p.files[0] || "منشور", 90), mime_type: "text/plain", web_view_link: `https://t.me/${p.post}`, status: "pending_extraction" });
      texts.set(id, { text: body, at: p.date || null });
      st.posts++;
    }
    for (const ph of p.photos) {
      const id = ph.post === p.post ? `tg:${p.post}#photo` : `tg:${ph.post}`;
      rows.push({ ...base, drive_file_id: id, name: short(title ? `صورة: ${title}` : `صورة من قناة المدرسة ${day}`, 90), mime_type: "image/jpeg", web_view_link: `https://t.me/${ph.post}`, status: "needs_ocr", status_detail: "صورة: تُقرأ ضوئيا" });
      st.photos++;
    }
  }
  await insertDocs(db, rows);
  await attachText(db, root.id, texts);
}

/* ------------------------------- واتساب ------------------------------- */
async function importWhatsApp(db: SupabaseClient, src: Src, root: Root) {
  const drive = driveForRefreshToken(root.enc);
  const meta = await drive.files.get({ fileId: src.ref, fields: "name,size,webViewLink", supportsAllDrives: true });
  const group = (meta.data.name ?? "محادثة").replace(/\.zip$/i, "").replace(/^WhatsApp Chat\s*[-–]\s*|^محادثة واتساب مع\s*/i, "").trim();
  const entries = await zipEntries(drive, src.ref);
  const txt = entries.filter((e) => /\.txt$/i.test(e.name)).sort((a, b) => Number(/chat/i.test(b.name)) - Number(/chat/i.test(a.name)) || b.size - a.size)[0];
  if (!txt) throw new Error("لم يُعثر على ملف نص المحادثة داخل الملف المضغوط");
  const msgs = parseWhatsApp((await readEntry(driveRange(drive, src.ref), txt)).toString("utf8")).filter((m) => m.date >= SINCE);
  const byBase = new Map(entries.map((e) => [fileKey(baseName(e.name)), e]));

  const rows: Record<string, unknown>[] = [];
  const texts = new Map<string, { text: string; at: string | null }>();
  const days = new Map<string, WaMessage[]>();
  for (const m of msgs) days.set(m.date, [...(days.get(m.date) ?? []), m]);
  let media = 0;
  const base = { root_id: root.id, school_id: root.school_id, web_view_link: meta.data.webViewLink, last_seen_at: new Date().toISOString() };

  for (const [day, list] of days) {
    const body = list.filter((m) => m.text.split(/\s+/).length >= 3).map((m) => `${m.time} ${m.author}: ${m.text}`).join("\n");
    if (body) {
      const id = `wa:${src.ref}:day:${day}`;
      const top = list.map((m) => m.text).sort((a, b) => b.length - a.length)[0] ?? "";
      rows.push({ ...base, drive_file_id: id, name: short(`${day} · ${firstLine(top)}`, 90), mime_type: "text/plain", folder_path: `واتساب ${group}/${day}`, drive_modified_at: `${day}T12:00:00+03:00`, status: "pending_extraction" });
      texts.set(id, { text: body, at: `${day}T12:00:00+03:00` });
    }
    list.forEach((m, i) => {
      for (const a of m.attachments) {
        const kind = MEDIA_KIND(a);
        const e = byBase.get(fileKey(a));
        if (kind === "skip" || !e) continue;
        // التعليق المرافق، أو رسالة المرسلة نفسها قبل الصورة أو بعدها مباشرة
        const near = [m.text, list[i + 1]?.author === m.author ? list[i + 1].text : "", list[i - 1]?.author === m.author ? list[i - 1].text : ""].find((t) => t && t.split(/\s+/).length >= 2) ?? "";
        const ext = a.toLowerCase().split(".").pop()!;
        rows.push({
          ...base, drive_file_id: `wa:${src.ref}:${e.name}`, mime_type: MIME[ext] ?? "application/octet-stream", size_bytes: e.size,
          name: short(near ? `${kind === "image" ? "صورة" : "ملف"}: ${firstLine(near)}` : a, 90),
          folder_path: `واتساب ${group}/${day}`, drive_modified_at: `${day}T${m.time}:00+03:00`, drive_created_at: `${day}T${m.time}:00+03:00`,
          status: kind === "image" ? "needs_ocr" : "pending_extraction", status_detail: kind === "image" ? "صورة: تُقرأ ضوئيا" : null,
        });
        media++;
      }
    });
  }
  await insertDocs(db, rows);
  await attachText(db, root.id, texts);
  return { done: true, state: { v: WA_VERSION, messages: msgs.length, days: texts.size, media }, summary: `${msgs.length} رسالة في ${texts.size} يوما و${media} مرفقا`, title: group };
}

/** يُرفع عند تحسين قارئ المحادثات، فيُعاد استيراد ما سبق (دون تكرار ما أُضيف) */
const WA_VERSION = 2;

/** يشغّل مصادر التواصل المعلقة ضمن مهلة؛ يعود بما بقي */
export async function runSocial(db: SupabaseClient, budgetMs = 200_000) {
  const deadline = Date.now() + budgetMs;
  const { data: all } = await db.from("social_sources").select("id, kind, ref, title, state, root_id, status").order("created_at");
  const srcs = (all ?? []).filter((s) => ["pending", "active"].includes(s.status) || (s.kind === "whatsapp" && s.status !== "failed" && (s.state as { v?: number })?.v !== WA_VERSION));
  const log: string[] = [];
  for (const s of (srcs ?? []) as (Src & { status: string })[]) {
    if (Date.now() > deadline) break;
    const { data: r } = await db.from("drive_roots").select("id, school_id, connection:drive_connections(refresh_token_enc)").eq("id", s.root_id).single();
    if (!r) continue;
    const root: Root = { id: r.id, school_id: r.school_id, enc: (r.connection as unknown as { refresh_token_enc: string }).refresh_token_enc };
    try {
      const res = s.kind === "telegram" ? await importTelegram(db, s, root, deadline) : await importWhatsApp(db, s, root);
      await db.from("social_sources").update({
        state: res.state, status: res.done ? "done" : "active", status_detail: res.summary, last_run_at: new Date().toISOString(),
        ...("title" in res && res.title ? { title: res.title } : {}),
      }).eq("id", s.id);
      log.push(`${s.kind === "telegram" ? "تلجرام" : "واتساب"}: ${res.summary}${res.done ? "" : " (يكمل في الدفعة التالية)"}`);
    } catch (e) {
      await db.from("social_sources").update({ status: "failed", status_detail: String((e as Error).message).slice(0, 400), last_run_at: new Date().toISOString() }).eq("id", s.id);
      log.push(`تعذر: ${(e as Error).message}`);
    }
  }
  const { count } = await db.from("social_sources").select("id", { count: "exact", head: true }).in("status", ["pending", "active"]);
  return { log, remaining: Date.now() > deadline ? (count ?? 0) : 0 };
}

