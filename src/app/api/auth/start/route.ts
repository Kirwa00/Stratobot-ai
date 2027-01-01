import { NextRequest, NextResponse } from "next/server";
import { clientIp, jsonBody, sameOrigin } from "@/lib/server/request";
import { startSignIn } from "@/lib/server/user-auth";

// Emails a 6-digit sign-in code.
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await jsonBody(req);
  const r = await startSignIn({ email: body?.email, ip: clientIp(req) });
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status });
}
