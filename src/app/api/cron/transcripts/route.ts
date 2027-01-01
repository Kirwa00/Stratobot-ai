import { NextResponse } from "next/server";
import { sendDueTranscripts } from "@/lib/server/transcripts";

// Daily backstop (vercel.json) for chats that went quiet with no visits after
// them. Open to anyone on purpose: it takes no input, reveals nothing, and can
// only send the owner a transcript that was due anyway.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    await sendDueTranscripts();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[transcripts] cron failed", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
