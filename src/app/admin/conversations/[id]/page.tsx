import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getConversation } from "@/lib/server/admin-chat";
import { isAdmin } from "@/lib/server/admin-data";
import { getDb } from "@/lib/server/db";
import { when } from "../when";
import { DeleteVisitor } from "./DeleteVisitor";

export const dynamic = "force-dynamic";

export default async function AdminConversation({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/conversations");
  const db = await getDb();
  const found = db && (await getConversation(db, (await params).id));
  if (!found) notFound();
  const { conversation: c, messages } = found;

  return (
    <main className="flex-1 px-4 py-6 flex flex-col gap-5 max-w-3xl">
      <Link href="/admin/conversations" className="text-sm text-secondary hover:underline">
        All conversations
      </Link>
      <div>
        <h1 className="font-display text-2xl text-chalk break-all">{c.email}</h1>
        <p className="text-sm text-chalk/60 mt-1">
          Started {when(c.created_at)}
          {c.page && ` on ${c.page}`}
        </p>
      </div>

      {c.strategy && (
        <section className="rounded-lg border border-outline bg-slate px-4 py-3">
          <h2 className="text-sm font-semibold text-chalk mb-1">Strategy</h2>
          <p className="text-sm text-chalk/85 leading-relaxed whitespace-pre-wrap break-words">{c.strategy}</p>
        </section>
      )}

      <ol className="flex flex-col gap-4">
        {messages.map((m) => (
          <li key={m.id}>
            <p className="text-xs text-chalk/60 mb-1">
              <span className="font-semibold text-chalk">{m.role === "user" ? "Visitor" : "StratoBot"}</span> · {when(m.created_at)}
              {m.is_question && <span className="text-secondary"> · Question</span>}
            </p>
            <p className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${m.role === "user" ? "text-chalk" : "text-chalk/70"}`}>
              {m.content}
            </p>
          </li>
        ))}
      </ol>

      <DeleteVisitor userId={c.user_id} email={c.email} />
    </main>
  );
}
