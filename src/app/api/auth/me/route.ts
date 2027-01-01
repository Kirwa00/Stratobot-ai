import { NextRequest, NextResponse, after } from "next/server";
import { getDb } from "@/lib/server/db";
import { sweepIfDue } from "@/lib/server/transcripts";
import { USER_COOKIE, chatReady, readUserSession, userFromCookie } from "@/lib/server/user-auth";

// Who is signed in, and whether the chat is switched on. Every page asks, so visitors without a session skip the database.
// It also prompts any chat transcripts that are due, after the response is sent.
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const cookie = req.cookies.get(USER_COOKIE)?.value;
  let email: string | null = null;
  if (readUserSession(cookie)) {
    const db = await getDb();
    email = db ? ((await userFromCookie(cookie, db))?.email ?? null) : null;
  }
  after(sweepIfDue);
  return NextResponse.json({ email, chat: chatReady() }, { headers: { "Cache-Control": "private, no-store" } });
}
