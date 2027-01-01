import { NextRequest, NextResponse } from "next/server";
import { deleteVisitor } from "@/lib/server/admin-chat";
import { isAdmin } from "@/lib/server/admin-data";
import { getDb } from "@/lib/server/db";
import { jsonBody } from "@/lib/server/request";

// Admin: delete a visitor and everything they said, for example when they ask.
export const runtime = "nodejs";

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const userId = (await jsonBody(req))?.userId;
  if (typeof userId !== "string") return NextResponse.json({ error: "missing userId" }, { status: 400 });
  const db = await getDb();
  if (!db) return NextResponse.json({ error: "no database" }, { status: 503 });
  return (await deleteVisitor(db, userId))
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "not_found" }, { status: 404 });
}
