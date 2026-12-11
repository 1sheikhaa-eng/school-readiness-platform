import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTelegramPage } from "./telegram";
import { parseWhatsApp } from "./whatsapp";
import { listZip, readEntry } from "./zip";
import { parseSocialLink } from "./link";

describe("whatsapp", () => {
  it("parses Android Arabic export with attachments and multi-line", () => {
    const raw = "١٥‏/٩‏/٢٠٢٦ ٩:٠٥ ص - أ. نورة: نفذنا اليوم حملة التغذية الصحية\nمع طالبات أول متوسط\n15/9/2026 9:06 ص - أ. نورة: IMG-20260915-WA0003.jpg (ملف مرفق)\n15/9/2026 1:10 م - سارة: رقمي 0551234567\n1/7/2026 9:00 ص - قديمة: قبل العام";
    const m = parseWhatsApp(raw);
    expect(m[0]).toMatchObject({ date: "2026-09-15", time: "09:05", author: "أ. نورة" });
    expect(m[0].text).toContain("أول متوسط");
    expect(m[1].attachments).toEqual(["IMG-20260915-WA0003.jpg"]);
    expect(m[2].time).toBe("13:10");
    expect(m[2].text).toContain("[رقم]");
  });
  it("parses iOS export", () => {
    const m = parseWhatsApp("[20/10/2026, 10:15:02 AM] Huda: <attached: 00000012-PHOTO-2026-10-20-10-15-02.jpg>\n[20/10/2026, 10:16:00 AM] Huda: خطة الإخلاء");
    expect(m[0]).toMatchObject({ date: "2026-10-20", attachments: ["00000012-PHOTO-2026-10-20-10-15-02.jpg"] });
    expect(m[1].text).toBe("خطة الإخلاء");
  });
});

describe("zip", () => {
  it("reads index and entries by range", async () => {
    const buf = readFileSync("/tmp/t.zip");
    const read = async (a: number, b: number) => buf.subarray(a, b + 1);
    const e = await listZip(read, buf.length);
    expect(e.map((x) => x.name)).toEqual(["_chat.txt", "IMG-1.jpg"]);
    expect((await readEntry(read, e[0])).toString()).toContain("صباح الخير");
    expect((await readEntry(read, e[1])).length).toBe(1000);
  });
});

describe("telegram", () => {
  it("parses posts, photos, files and paging", () => {
    const html = `<link rel="prev" href="/s/alabnaaschool?before=3520">
<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="alabnaaschool/3525">
<div class="tgme_widget_message_text js-message_text" dir="auto">نود ابلاغكم بفحص طالبات<br/>التوجيه الصحي &amp; الأسرة</div>
<a class="tgme_widget_message_date" href="https://t.me/alabnaaschool/3525"><time datetime="2026-12-01T14:41:00+00:00" class="time">14:41</time></a></div></div>
<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="alabnaaschool/3533">
<a class="tgme_widget_message_photo_wrap 1 2" href="https://t.me/alabnaaschool/3533?single" style="width:800px;background-image:url('https://cdn4.telesco.pe/file/a.jpg')"></a>
<div class="tgme_widget_message_document_title accent_color" dir="auto">منشورات إخلاء المدرسة.pdf</div>
<time datetime="2026-12-06T05:58:00+00:00" class="time">05:58</time></div></div>`;
    const p = parseTelegramPage(html);
    expect(p.before).toBe(3520);
    expect(p.posts[0].text).toBe("نود ابلاغكم بفحص طالبات\nالتوجيه الصحي & الأسرة");
    expect(p.posts[1].photos).toEqual([{ post: "alabnaaschool/3533", url: "https://cdn4.telesco.pe/file/a.jpg" }]);
    expect(p.posts[1].files).toEqual(["منشورات إخلاء المدرسة.pdf"]);
  });
  it("recognizes links", () => {
    expect(parseSocialLink("https://t.me/alabnaaschool")).toEqual({ kind: "telegram", ref: "alabnaaschool" });
    expect(parseSocialLink("https://drive.google.com/file/d/18Z-EKWA7XrZ6fj8ZqT4Hq94FH1kFcVjp/view?usp=sharing")).toEqual({ kind: "whatsapp", ref: "18Z-EKWA7XrZ6fj8ZqT4Hq94FH1kFcVjp" });
  });
});
