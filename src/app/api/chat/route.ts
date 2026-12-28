import { NextRequest, NextResponse } from "next/server";
import { latestConversation, sendMessage } from "@/lib/server/chat";
import { getDb } from "@/lib/server/db";
import { jsonBody, sameOrigin } from "@/lib/server/request";
import { USER_COOKIE, userFromCookie } from "@/lib/server/user-auth";

// The chat widget. Signed-in visitors only, so every conversation has a verified email.
export const runtime = "nodejs";
export const maxDuration = 120;

async function session(req: NextRequest) {
  const db = await getDb();
  const user = db ? await userFromCookie(req.cookies.get(USER_COOKIE)?.value, db) : null;
  return db && user ? { db, user } : null;
}

const signInFirst = () => NextResponse.json({ error: "Sign in to chat." }, { status: 401 });

/** The visitor's most recent conversation. */
export async function GET(req: NextRequest) {
  const s = await session(req);
  if (!s) return signInFirst();
  const conversation = await latestConversation(s.db, s.user.id);
  return NextResponse.json({ conversation }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const s = await session(req);
  if (!s) return signInFirst();
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "The assistant isn't switched on yet." }, { status: 503 });
  }
  const body = await jsonBody(req);
  const r = await sendMessage(s.db, s.user, { text: body?.text, conversationId: body?.conversationId, page: body?.page });
  return r.ok
    ? NextResponse.json({ conversationId: r.conversationId, message: r.message })
    : NextResponse.json({ error: r.error, conversationId: r.conversationId }, { status: r.status });
}
