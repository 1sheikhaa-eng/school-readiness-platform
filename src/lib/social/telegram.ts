/** قراءة منشورات قناة تلجرام عامة من صفحة المعاينة العامة t.me/s/<القناة> */
export interface TgPost {
  id: number;
  post: string; // channel/123
  date: string; // ISO
  text: string;
  photos: { post: string; url: string }[];
  files: string[];
  hasVideo: boolean;
}

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .trim();

export function parseTelegramPage(html: string): { posts: TgPost[]; before: number | null } {
  const chunks = html.split(/class="tgme_widget_message_wrap/).slice(1);
  const posts: TgPost[] = [];
  for (const c of chunks) {
    const post = c.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const id = Number(post.split("/").pop());
    const date = c.match(/<time[^>]*datetime="([^"]+)"/)?.[1] ?? "";
    const textHtml = c.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    const photos: TgPost["photos"] = [];
    for (const tag of c.match(/<a[^>]*tgme_widget_message_photo_wrap[^>]*>/g) ?? []) {
      const href = tag.match(/href="https?:\/\/t\.me\/([^"?]+)/)?.[1];
      const url = tag.match(/background-image:url\(['"]?([^'")]+)['"]?\)/)?.[1];
      if (url) photos.push({ post: href ?? post, url });
    }
    const files = [...c.matchAll(/tgme_widget_message_document_title[^>]*>([\s\S]*?)<\/div>/g)].map((m) => decode(m[1]));
    posts.push({ id, post, date, text: decode(textHtml), photos, files, hasVideo: /tgme_widget_message_video/.test(c) });
  }
  const prev = html.match(/<link rel="prev" href="[^"]*before=(\d+)/)?.[1];
  const min = posts.length ? Math.min(...posts.map((p) => p.id)) : null;
  return { posts, before: prev ? Number(prev) : min };
}

/** رابط صورة منشور واحد (روابط الصور مؤقتة، فتُجلب من جديد عند الحاجة) */
export async function telegramPhotoUrl(post: string): Promise<string | null> {
  const r = await fetch(`https://t.me/${post}?embed=1&single=1`, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!r.ok) return null;
  const html = await r.text();
  return html.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\(['"]?([^'")]+)/)?.[1] ?? null;
}
