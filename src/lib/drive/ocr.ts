import "server-only";
import path from "node:path";
import sharp from "sharp";
import { createWorker, OEM, type Worker } from "tesseract.js";
import { extractImages, getDocumentProxy } from "unpdf";

/**
 * تعرف ضوئي محلي على الخادم (Tesseract) للعربية والإنجليزية.
 * لا تُرسل الصور أو الوثائق إلى أي خدمة ذكاء اصطناعي خارجية.
 */

let workerP: Promise<Worker> | null = null;
function worker() {
  workerP ??= createWorker(["ara", "eng"], OEM.LSTM_ONLY, {
    langPath: path.join(process.cwd(), "ocr-data"),
    cachePath: "/tmp/ocr-cache",
    gzip: true,
  });
  return workerP;
}

export interface OcrPage {
  text: string;
  confidence: number; // 0..100
}

/** يجرب الاتجاه الأصلي ثم المدوَّر عند ضعف الثقة (صور الجوال كثيرا ما تكون مقلوبة) */
export async function ocrImage(input: Buffer): Promise<OcrPage> {
  const w = await worker();
  let best: OcrPage = { text: "", confidence: 0 };
  for (const rot of [0, 270, 90]) {
    const buf = await sharp(input, { failOn: "none" })
      .rotate() // اتجاه EXIF
      .rotate(rot)
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .grayscale()
      .normalize()
      .png()
      .toBuffer();
    const r = await w.recognize(buf);
    if (r.data.confidence > best.confidence) best = { text: r.data.text.trim(), confidence: r.data.confidence };
    if (best.confidence >= 70) break;
  }
  return best;
}

/** صفحات PDF الممسوحة: تُقرأ الصورة الأكبر في كل صفحة (حتى maxPages صفحات) */
export async function ocrScannedPdf(buf: Buffer, maxPages = 8): Promise<OcrPage[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const pages: OcrPage[] = [];
  for (let p = 1; p <= Math.min(pdf.numPages, maxPages); p++) {
    const imgs = await extractImages(pdf, p).catch(() => []);
    const img = imgs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!img || img.width < 200 || img.height < 200) {
      pages.push({ text: "", confidence: 0 });
      continue;
    }
    const channels = Math.round(img.data.length / (img.width * img.height)) as 1 | 2 | 3 | 4;
    const png = await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels } }).png().toBuffer();
    pages.push(await ocrImage(png));
  }
  return pages;
}
