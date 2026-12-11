import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "منصة الجاهزية — متوسطة وثانوية الأبناء",
    short_name: "جاهزية الأبناء",
    description: "التقويم الذاتي والاستعداد للتقويم الخارجي والاعتماد المدرسي",
    start_url: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#ffffff",
    theme_color: "#1d8580",
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
