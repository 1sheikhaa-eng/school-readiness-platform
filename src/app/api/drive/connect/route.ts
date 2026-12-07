import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole, MANAGERS } from "@/lib/auth";
import { DRIVE_SCOPES, oauthClient } from "@/lib/drive/google";

export async function GET(req: Request) {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, [...MANAGERS, "tech_admin"])) return new NextResponse("غير مصرح", { status: 403 });
  const state = randomBytes(24).toString("base64url");
  let client;
  try {
    client = oauthClient();
  } catch (e) {
    return NextResponse.redirect(new URL(`/drive?msg=${encodeURIComponent((e instanceof Error ? e.message : String(e)) + " — افتحي /setup-check")}`, req.url));
  }
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: DRIVE_SCOPES,
    state,
    include_granted_scopes: false,
  });
  const res = NextResponse.redirect(url);
  res.cookies.set("drive_oauth_state", state, { httpOnly: true, secure: new URL(req.url).protocol === "https:", sameSite: "lax", maxAge: 600, path: "/api/drive" });
  return res;
}
