import { NextResponse } from "next/server";
import { processOcr, processPending, syncRoot } from "@/lib/drive/sync";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 300;

/** مزامنة دورية (Vercel Cron) محمية بـ CRON_SECRET */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return new NextResponse("غير مصرح", { status: 401 });
  const db = supabaseAdmin();
  const { data: roots } = await db.from("drive_roots").select("id").eq("is_active", true);
  const out: Record<string, unknown> = {};
  for (const r of roots ?? []) {
    try {
      out[r.id] = await syncRoot(db, r.id);
    } catch (e) {
      out[r.id] = { error: (e as Error).message };
    }
  }
  const processed = await processPending(db, 15);
  const ocr = await processOcr(db, 150_000);
  return NextResponse.json({ roots: out, processed: processed.length, ocr });
}
