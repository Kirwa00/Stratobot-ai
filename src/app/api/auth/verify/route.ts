import { NextRequest, NextResponse } from "next/server";
import { jsonBody, sameOrigin } from "@/lib/server/request";
import { USER_COOKIE, USER_SESSION_DAYS, finishSignIn } from "@/lib/server/user-auth";

// Exchanges the emailed code for a session cookie.
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await jsonBody(req);
  const r = await finishSignIn({ email: body?.email, code: body?.code });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const res = NextResponse.json({ email: r.user.email });
  res.cookies.set(USER_COOKIE, r.cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: USER_SESSION_DAYS * 86_400,
  });
  return res;
}
