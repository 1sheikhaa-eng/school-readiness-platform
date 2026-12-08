import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // كل الصفحات خاصة بالمستخدم وحساسة: لا تخزين مؤقت ولا تقديم مسبق لبيانات المدارس
  cacheComponents: false,
  serverExternalPackages: ["unpdf", "exceljs", "mammoth", "googleapis", "tesseract.js", "tesseract.js-core", "sharp"],
  // ملفات التعرف الضوئي المحلي (العربية والإنجليزية) ومحرك Tesseract
  outputFileTracingIncludes: {
    "/drive": ["./ocr-data/**", "./node_modules/tesseract.js/**", "./node_modules/tesseract.js-core/**"],
    "/api/cron/sync": ["./ocr-data/**", "./node_modules/tesseract.js/**", "./node_modules/tesseract.js-core/**"],
  },
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
