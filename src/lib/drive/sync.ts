import "server-only";
import type { drive_v3 } from "googleapis";
import type { SupabaseClient } from "@supabase/supabase-js";
import { findDuplicates } from "../text/dedupe";
import { detectLanguage, normalizeText, sha256, simhash } from "../text/normalize";
import { GOOGLE_FOLDER, parseBuffer, planExtraction } from "./extract";
import { driveForRefreshToken, httpStatus } from "./google";
import { fetchDocBytes, isSocial } from "../social/bytes";

const FILE_FIELDS = "id,name,mimeType,md5Checksum,modifiedTime,createdTime,size,webViewLink,trashed";
const MAX_FILES_PER_ROOT = 5000;
const MAX_BYTES = 30 * 1024 * 1024;

interface Listed {
  id: string;
  name: string;
  mimeType: string;
  md5: string | null;
  modifiedTime: string | null;
  createdTime: string | null;
  size: number | null;
  webViewLink: string | null;
  path: string;
}

async function listRecursive(drive: drive_v3.Drive, rootId: string): Promise<Listed[]> {
  const out: Listed[] = [];
  const visited = new Set<string>();
  let queue: { id: string; path: string }[] = [{ id: rootId, path: "" }];
  // قراءة المجلدات على دفعات متوازية لتحمل آلاف الملفات ضمن مهلة الخادم
  while (queue.length && out.length < MAX_FILES_PER_ROOT) {
    const batch = queue.filter((q) => !visited.has(q.id)).slice(0, 8);
    queue = queue.filter((q) => !batch.includes(q));
    batch.forEach((b) => visited.add(b.id));
    const results = await Promise.all(
      batch.map(async ({ id, path }) => {
        const files: drive_v3.Schema$File[] = [];
        let pageToken: string | undefined;
        do {
          const res = await drive.files.list({
            q: `'${id}' in parents and trashed = false`,
            fields: `nextPageToken, files(${FILE_FIELDS})`,
            pageSize: 1000,
            pageToken,
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
          });
          files.push(...(res.data.files ?? []));
          pageToken = res.data.nextPageToken ?? undefined;
        } while (pageToken);
        return { path, files };
      }),
    );
    for (const { path, files } of results) {
      for (const f of files) {
        if (f.mimeType === GOOGLE_FOLDER) {
          queue.push({ id: f.id!, path: path ? `${path}/${f.name}` : f.name! });
          continue;
        }
        out.push({
          id: f.id!,
          name: f.name ?? "",
          mimeType: f.mimeType ?? "",
          md5: f.md5Checksum ?? null,
          modifiedTime: f.modifiedTime ?? null,
          createdTime: f.createdTime ?? null,
          size: f.size ? Number(f.size) : null,
          webViewLink: f.webViewLink ?? null,
          path,
        });
      }
    }
  }
  return out.slice(0, MAX_FILES_PER_ROOT);
}

async function alert(db: SupabaseClient, a: { kind: string; school_id: string | null; document_id?: string; node_id?: string; message: string; action_required: string; dedupe_key: string }) {
  await db.from("alerts").upsert({ ...a, status: "open" }, { onConflict: "dedupe_key", ignoreDuplicates: true });
}

/** مزامنة تفاضلية لمجلد جذر: إضافات وتعديلات وحذف وانقطاع وصول */
export async function syncRoot(db: SupabaseClient, rootId: string) {
  const { data: root, error } = await db
    .from("drive_roots")
    .select("id, folder_id, school_id, connection:drive_connections(refresh_token_enc, revoked_at)")
    .eq("id", rootId)
    .single();
  if (error || !root) throw new Error(`مجلد غير موجود: ${error?.message}`);
  const conn = root.connection as unknown as { refresh_token_enc: string; revoked_at: string | null };
  if (conn.revoked_at) throw new Error("تم إلغاء ربط حساب Google لهذا المجلد");
  const drive = driveForRefreshToken(conn.refresh_token_enc);

  const summary = { listed: 0, added: 0, modified: 0, removed: 0, inaccessible: 0, at: new Date().toISOString(), error: null as string | null };
  let listed: Listed[];
  try {
    const meta = await drive.files.get({ fileId: root.folder_id, fields: "id,name", supportsAllDrives: true });
    await db.from("drive_roots").update({ folder_name: meta.data.name }).eq("id", root.id);
    listed = await listRecursive(drive, root.folder_id);
  } catch (e) {
    summary.error = `تعذر الوصول إلى المجلد (HTTP ${httpStatus(e) ?? "?"})`;
    await db.from("drive_roots").update({ last_sync_summary: summary, last_synced_at: summary.at }).eq("id", root.id);
    await alert(db, {
      kind: "root_inaccessible",
      school_id: root.school_id,
      message: `تعذر الوصول إلى مجلد الشواهد ${root.folder_id}`,
      action_required: "التحقق من مشاركة المجلد مع الحساب المرتبط أو إعادة الربط",
      dedupe_key: `root_inaccessible:${root.id}:${summary.at.slice(0, 10)}`,
    });
    return summary;
  }
  summary.listed = listed.length;

  // ملفات محادثات واتساب المصدَّرة داخل المجلد تُسجَّل مصادر للاستيراد تلقائيا
  const chats = listed.filter((f) => /zip/i.test(f.mimeType) && /whatsapp|واتس/i.test(f.name));
  if (chats.length) {
    await db.from("social_sources").upsert(
      chats.map((f) => ({ root_id: root.id, kind: "whatsapp", ref: f.id, title: f.name.replace(/\.zip$/i, "").replace(/^WhatsApp Chat\s*[-–]\s*/i, "") })),
      { onConflict: "kind,ref", ignoreDuplicates: true },
    );
  }

  const existing: { id: string; drive_file_id: string; drive_md5: string | null; drive_modified_at: string | null; status: string; name: string; folder_path: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error: pErr } = await db
      .from("documents")
      .select("id, drive_file_id, drive_md5, drive_modified_at, status, name, folder_path")
      .eq("root_id", root.id)
      .order("id")
      .range(from, from + 999);
    if (pErr) throw new Error(pErr.message);
    existing.push(...(page ?? []));
    if (!page || page.length < 1000) break;
  }
  const byFile = new Map((existing ?? []).map((d) => [d.drive_file_id as string, d]));
  const seen = new Set<string>();
  const now = new Date().toISOString();
  const fresh: Record<string, unknown>[] = [];

  for (const f of listed) {
    seen.add(f.id);
    const plan = planExtraction(f.mimeType);
    const tooBig = f.size !== null && f.size > MAX_BYTES;
    const initialStatus = tooBig ? "unsupported" : plan.kind === "unsupported" ? "unsupported" : plan.kind === "ocr" ? "needs_ocr" : "pending_extraction";
    const detail = tooBig ? "حجم الملف يتجاوز 30MB" : plan.kind === "unsupported" ? plan.reason : plan.kind === "ocr" ? "صورة: تُقرأ ضوئيا" : null;
    const base = {
      name: f.name,
      mime_type: f.mimeType,
      folder_path: f.path,
      web_view_link: f.webViewLink,
      size_bytes: f.size,
      drive_created_at: f.createdTime,
      last_seen_at: now,
    };
    const prev = byFile.get(f.id);
    if (!prev) {
      fresh.push({
        ...base,
        root_id: root.id,
        school_id: root.school_id,
        drive_file_id: f.id,
        drive_md5: f.md5,
        drive_modified_at: f.modifiedTime,
        status: initialStatus,
        status_detail: detail,
      });
      summary.added++;
      continue;
    }
    const changed =
      (f.md5 && f.md5 !== prev.drive_md5) ||
      (!f.md5 && f.modifiedTime && prev.drive_modified_at && Date.parse(f.modifiedTime) > Date.parse(prev.drive_modified_at as string));
    const revived = ["deleted", "inaccessible"].includes(prev.status as string);
    if (changed || revived) {
      summary.modified++;
      await db
        .from("documents")
        .update({ ...base, drive_md5: f.md5, drive_modified_at: f.modifiedTime, status: initialStatus, status_detail: detail })
        .eq("id", prev.id);
    } else if (prev.name !== f.name || prev.folder_path !== f.path) {
      await db.from("documents").update(base).eq("id", prev.id);
    }
  }
  for (let i = 0; i < fresh.length; i += 500) {
    const { error: insErr } = await db.from("documents").insert(fresh.slice(i, i + 500));
    if (insErr) throw new Error(`تعذر حفظ قائمة الملفات: ${insErr.message}`);
  }

  // ملفات لم تعد ظاهرة: نميز بين الحذف وانقطاع الوصول
  for (const d of existing ?? []) {
    if (seen.has(d.drive_file_id as string) || isSocial(d.drive_file_id as string) || ["deleted", "inaccessible"].includes(d.status as string)) continue;
    let status: "deleted" | "inaccessible" = "deleted";
    let detail = "حُذف أو نُقل خارج مجلد الشواهد";
    try {
      const g = await drive.files.get({ fileId: d.drive_file_id as string, fields: "id,trashed", supportsAllDrives: true });
      detail = g.data.trashed ? "نُقل إلى سلة المهملات" : "نُقل خارج مجلد الشواهد المعتمد";
    } catch (e) {
      const code = httpStatus(e);
      if (code === 403) {
        status = "inaccessible";
        detail = "سُحبت صلاحية الوصول: الملف غير قابل للتحقق";
      } else if (code !== 404) {
        status = "inaccessible";
        detail = `تعذر التحقق من الملف (HTTP ${code ?? "?"})`;
      }
    }
    await db.from("documents").update({ status, status_detail: detail }).eq("id", d.id);
    if (status === "deleted") summary.removed++;
    else summary.inaccessible++;
    const { count } = await db.from("evidence_links").select("id", { count: "exact", head: true }).eq("document_id", d.id).eq("status", "approved");
    if (count) {
      await db.from("evidence_links").update({ needs_rereview: true }).eq("document_id", d.id);
      await alert(db, {
        kind: "evidence_source_lost",
        school_id: root.school_id,
        document_id: d.id as string,
        message: `وثيقة مرتبطة بـ ${count} شاهد معتمد: ${detail}`,
        action_required: "استعادة الوثيقة أو استبدال الشاهد وإعادة تقويم المؤشرات المتأثرة",
        dedupe_key: `evidence_source_lost:${d.id}:${status}`,
      });
    }
  }

  await db.from("drive_roots").update({ last_synced_at: summary.at, last_sync_summary: summary }).eq("id", root.id);
  return summary;
}

/** معالجة دفعة من الملفات المعلقة: تنزيل واستخراج وإنشاء نسخة جديدة */
export async function processPending(db: SupabaseClient, limit = 10) {
  const { data: docs } = await db
    .from("documents")
    .select("id, school_id, drive_file_id, name, mime_type, current_version_id, root:drive_roots(connection:drive_connections(refresh_token_enc))")
    .eq("status", "pending_extraction")
    .order("first_seen_at")
    .limit(limit);
  const results: { id: string; status: string }[] = [];
  const touchedSchools = new Set<string | null>();

  for (const d of docs ?? []) {
    const enc = (d.root as unknown as { connection: { refresh_token_enc: string } }).connection.refresh_token_enc;
    const drive = driveForRefreshToken(enc);
    const plan = planExtraction(d.mime_type as string);
    try {
      let buf: Buffer;
      let parser: "pdf" | "docx" | "xlsx" | "text";
      if (plan.kind === "export") {
        const r = await drive.files.export({ fileId: d.drive_file_id as string, mimeType: plan.exportMime }, { responseType: "arraybuffer" });
        buf = Buffer.from(r.data as ArrayBuffer);
        parser = plan.parser;
      } else if (plan.kind === "download") {
        buf = await fetchDocBytes(drive, d.drive_file_id as string, d.mime_type as string);
        parser = plan.parser;
      } else {
        await db.from("documents").update({ status: plan.kind === "ocr" ? "needs_ocr" : "unsupported" }).eq("id", d.id);
        continue;
      }
      const meta = isSocial(d.drive_file_id as string)
        ? { data: { modifiedTime: null, md5Checksum: null } }
        : await drive.files.get({ fileId: d.drive_file_id as string, fields: "md5Checksum,modifiedTime", supportsAllDrives: true });
      const ex = await parseBuffer(parser, buf, `${plan.kind}:${parser}`);
      const full = ex.pages.join("\n\n");
      const norm = normalizeText(full);
      const wordCount = norm ? norm.split(" ").length : 0;
      const { data: ver, error: vErr } = await db
        .from("document_versions")
        .insert({
          document_id: d.id,
          drive_modified_at: meta.data.modifiedTime,
          drive_md5: meta.data.md5Checksum ?? null,
          content_hash: sha256(norm),
          simhash: simhash(full),
          page_texts: ex.pages,
          page_count: ex.pages.length,
          word_count: wordCount,
          language: detectLanguage(full),
          extraction_method: ex.method,
          extraction_confidence: ex.confidence,
          search_text: norm.slice(0, 500_000),
        })
        .select("id")
        .single();
      if (vErr) throw vErr;
      const status = ex.needsOcr || wordCount === 0 ? "needs_ocr" : "extracted";
      await db
        .from("documents")
        .update({
          current_version_id: ver.id,
          status,
          status_detail: status === "needs_ocr" ? "لا يوجد نص قابل للاستخراج في أغلب الصفحات (ممسوح ضوئيا غالبا)" : null,
        })
        .eq("id", d.id);

      // تعديل وثيقة بُني عليها حكم: لا نستبدل بصمت
      if (d.current_version_id) {
        const { data: linked } = await db
          .from("evidence_links")
          .select("id, node_id")
          .eq("document_id", d.id)
          .neq("version_id", ver.id)
          .in("status", ["approved", "reviewed"]);
        if (linked?.length) {
          await db.from("evidence_links").update({ needs_rereview: true }).in("id", linked.map((l) => l.id));
          const nodes = [...new Set(linked.map((l) => l.node_id))];
          await db.from("assessments").update({ needs_review: true }).eq("school_id", d.school_id).in("node_id", nodes);
          await alert(db, {
            kind: "evidence_changed",
            school_id: d.school_id as string | null,
            document_id: d.id as string,
            message: `تعدّلت الوثيقة «${d.name}» بعد اعتمادها شاهدا لـ ${nodes.length} مؤشر`,
            action_required: "مراجعة النسخة الجديدة ومقارنتها بالسابقة، ثم إعادة اعتماد الشاهد أو رفضه",
            dedupe_key: `evidence_changed:${d.id}:${ver.id}`,
          });
        }
      }
      touchedSchools.add(d.school_id as string | null);
      results.push({ id: d.id as string, status });
    } catch (e) {
      const code = httpStatus(e);
      const status = code === 403 || code === 404 ? "inaccessible" : "extraction_failed";
      await db
        .from("documents")
        .update({ status, status_detail: `${(e as Error).message ?? "خطأ"}`.slice(0, 500) })
        .eq("id", d.id);
      results.push({ id: d.id as string, status });
    }
  }

  for (const s of touchedSchools) await refreshDuplicates(db, s);
  return results;
}

/** إعادة حساب التكرار ضمن نطاق مدرسة واحدة (لا يُقارن بين المدارس لمنع تعميم الشواهد) */
export async function refreshDuplicates(db: SupabaseClient, schoolId: string | null) {
  let q = db
    .from("documents")
    .select("id, first_seen_at, drive_md5, duplicate_of, version:document_versions!documents_current_version_fk(content_hash, simhash, word_count)")
    .not("current_version_id", "is", null)
    .not("status", "in", "(deleted,inaccessible)");
  q = schoolId ? q.eq("school_id", schoolId) : q.is("school_id", null);
  const { data } = await q;
  const cands = (data ?? []).map((d) => {
    const v = d.version as unknown as { content_hash: string | null; simhash: string | null; word_count: number } | null;
    return {
      id: d.id as string,
      firstSeenAt: d.first_seen_at as string,
      driveMd5: (d.drive_md5 as string) ?? null,
      contentHash: v?.content_hash ?? null,
      simhash: v?.simhash ?? null,
      wordCount: v?.word_count ?? 0,
      prev: d.duplicate_of as string | null,
    };
  });
  const dups = findDuplicates(cands);
  for (const c of cands) {
    const dup = dups.get(c.id);
    if ((dup?.of ?? null) !== c.prev) {
      await db.from("documents").update({ duplicate_of: dup?.of ?? null, duplicate_kind: dup?.kind ?? null }).eq("id", c.id);
    }
  }
  return dups.size;
}

/**
 * قراءة ضوئية للصور والملفات الممسوحة على دفعات ضمن مهلة زمنية.
 * تُنشأ نسخة جديدة بالنص المقروء، وتُحدَّث الاقتراحات غير المعتمدة لتشير إليها.
 */
export async function processOcr(db: SupabaseClient, budgetMs = 240_000) {
  const { ocrImage, ocrScannedPdf } = await import("./ocr");
  const started = Date.now();
  const { data: docs } = await db
    .from("documents")
    .select("id, school_id, drive_file_id, name, mime_type, size_bytes, root:drive_roots(connection:drive_connections(refresh_token_enc))")
    .eq("status", "needs_ocr")
    .or("status_detail.is.null,status_detail.not.like.OCR:*")
    .order("first_seen_at")
    .limit(60);
  let done = 0;
  for (const d of docs ?? []) {
    if (Date.now() - started > budgetMs) break;
    const mime = d.mime_type as string;
    const isPdf = mime === "application/pdf" || mime === "application/vnd.google-apps.presentation";
    if (!mime.startsWith("image/") && !isPdf) {
      await db.from("documents").update({ status_detail: "OCR: نوع لا يُقرأ ضوئيا" }).eq("id", d.id);
      continue;
    }
    try {
      const enc = (d.root as unknown as { connection: { refresh_token_enc: string } }).connection.refresh_token_enc;
      const drive = driveForRefreshToken(enc);
      const buf = await fetchDocBytes(drive, d.drive_file_id as string, mime);
      const pages = isPdf ? await ocrScannedPdf(buf) : [await ocrImage(buf)];
      const full = pages.map((p) => p.text).join("\n\n");
      const norm = normalizeText(full);
      const words = norm ? norm.split(" ").length : 0;
      const conf = pages.length ? pages.reduce((a, p) => a + p.confidence, 0) / pages.length / 100 : 0;
      const meta = isSocial(d.drive_file_id as string)
        ? { data: { modifiedTime: null, md5Checksum: null } }
        : await drive.files.get({ fileId: d.drive_file_id as string, fields: "md5Checksum,modifiedTime", supportsAllDrives: true });
      const { data: ver, error } = await db
        .from("document_versions")
        .insert({
          document_id: d.id,
          drive_modified_at: meta.data.modifiedTime,
          drive_md5: meta.data.md5Checksum ?? null,
          content_hash: sha256(norm),
          simhash: simhash(full),
          page_texts: pages.map((p) => p.text),
          page_count: pages.length,
          word_count: words,
          language: detectLanguage(full),
          extraction_method: "ocr:tesseract",
          extraction_confidence: Math.round(conf * 100) / 100,
          search_text: normalizeText(`${d.name} ${full}`).slice(0, 500_000),
        })
        .select("id")
        .single();
      if (error) throw error;
      const ok = words >= 5 && conf >= 0.4;
      await db
        .from("documents")
        .update({
          current_version_id: ver.id,
          status: ok ? "extracted" : "needs_ocr",
          status_detail: ok ? null : "OCR: لا يوجد نص واضح (صورة فوتوغرافية غالبا) — يُعتمد على اسمها ومجلدها",
        })
        .eq("id", d.id);
      // الاقتراحات غير المعتمدة كانت مبنية على الاسم فقط: تُنقل إلى النسخة المقروءة
      await db.from("evidence_links").update({ version_id: ver.id }).eq("document_id", d.id).in("status", ["draft", "returned"]);
      done++;
    } catch (e) {
      const code = httpStatus(e);
      await db
        .from("documents")
        .update({ status_detail: `OCR: تعذرت القراءة (${code ?? (e as Error).message?.slice(0, 120) ?? "خطأ"})` })
        .eq("id", d.id);
    }
  }
  const { count } = await db
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("status", "needs_ocr")
    .or("status_detail.is.null,status_detail.not.like.OCR:*");
  return { done, remaining: count ?? 0 };
}
