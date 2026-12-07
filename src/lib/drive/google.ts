import "server-only";
import { google, type drive_v3 } from "googleapis";
import { decryptSecret } from "./crypto";
import { appBaseUrl, cleanEnv } from "@/lib/base-url";

/** صلاحية قراءة فقط. لا تُطلب صلاحية كتابة في المرحلة الأولى. */
export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.readonly", "openid", "email"];

/** معرّف عميل OAuth عام بطبيعته (يظهر في رابط موافقة Google)؛ السر وحده يبقى في متغيرات البيئة. */
const DEFAULT_GOOGLE_CLIENT_ID = "838117873384-os1eb7jsheqspgras93as5341ee8ece7.apps.googleusercontent.com";
export const googleClientId = () => {
  const v = cleanEnv("GOOGLE_CLIENT_ID");
  return v.endsWith(".apps.googleusercontent.com") ? v : DEFAULT_GOOGLE_CLIENT_ID;
};

export function oauthClient() {
  const id = googleClientId();
  const secret = cleanEnv("GOOGLE_CLIENT_SECRET");
  const base = appBaseUrl();
  const redirect = `${base}/api/drive/callback`;
  if (!secret) throw new Error("GOOGLE_CLIENT_SECRET غير مضبوط في Vercel");
  return new google.auth.OAuth2(id, secret, redirect);
}

export function driveForRefreshToken(encryptedRefreshToken: string): drive_v3.Drive {
  const auth = oauthClient();
  auth.setCredentials({ refresh_token: decryptSecret(encryptedRefreshToken) });
  return google.drive({ version: "v3", auth });
}

export function httpStatus(err: unknown): number | null {
  const e = err as { code?: number | string; status?: number; response?: { status?: number } };
  const c = e?.response?.status ?? e?.status ?? (typeof e?.code === "number" ? e.code : Number(e?.code));
  return Number.isFinite(c) ? (c as number) : null;
}

/** يستخرج معرف المجلد من رابط Drive أو يعيده كما هو */
export function parseFolderId(input: string): string | null {
  const s = input.trim();
  const m = s.match(/folders\/([A-Za-z0-9_-]{10,})/) ?? s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : null;
}
