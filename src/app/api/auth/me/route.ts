import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";
import { USER_COOKIE, chatReady, readUserSession, userFromCookie } from "@/lib/server/user-auth";

// Who is signed in, and whether the chat is switched on. Every page asks, so visitors without a session skip the database.
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const cookie = req.cookies.get(USER_COOKIE)?.value;
  let email: string | null = null;
  if (readUserSession(cookie)) {
    const db = await getDb();
    email = db ? ((await userFromCookie(cookie, db))?.email ?? null) : null;
  }
  return NextResponse.json({ email, chat: chatReady() }, { headers: { "Cache-Control": "private, no-store" } });
}
