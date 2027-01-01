import { NextResponse } from "next/server";
import { conversationsCsv } from "@/lib/server/admin-chat";
import { isAdmin } from "@/lib/server/admin-data";
import { getDb } from "@/lib/server/db";

export const runtime = "nodejs";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  if (!db) return NextResponse.json({ error: "no database" }, { status: 503 });
  const day = new Date().toISOString().slice(0, 10);
  // The byte-order mark makes Excel read the file as UTF-8.
  return new NextResponse(`\uFEFF${await conversationsCsv(db)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stratobot-chats-${day}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
