import { NextRequest, NextResponse } from "next/server";
import { sameOrigin } from "@/lib/server/request";
import { USER_COOKIE } from "@/lib/server/user-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(USER_COOKIE);
  return res;
}
