import Link from "next/link";
import { redirect } from "next/navigation";
import { listConversations, listQuestions } from "@/lib/server/admin-chat";
import { isAdmin } from "@/lib/server/admin-data";
import { getDb } from "@/lib/server/db";
import { when } from "./when";

// What visitors said to the chat assistant.
export const dynamic = "force-dynamic";

export default async function AdminConversations({ searchParams }: { searchParams: Promise<{ q?: string | string[]; view?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login?next=/admin/conversations");
  const params = await searchParams;
  const q = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim().slice(0, 200) ?? "";
  const questionsOnly = params.view === "questions";
  const db = await getDb().catch(() => null);
  if (!db) {
    return (
      <main className="flex-1 px-4 py-10">
        <p className="text-sm text-chalk/75">No database connected. See the dashboard for how to add one.</p>
      </main>
    );
  }

  const tab = (view: string, label: string, active: boolean) => (
    <Link
      href={`/admin/conversations?${new URLSearchParams({ ...(view && { view }), ...(q && { q }) })}`}
      className={`rounded-full px-3 py-1 text-sm border ${active ? "border-signal text-chalk" : "border-outline text-chalk/60"}`}
    >
      {label}
    </Link>
  );

  return (
    <main className="flex-1 px-4 py-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl text-chalk mr-4">Conversations</h1>
        {tab("", "All chats", !questionsOnly)}
        {tab("questions", "Questions only", questionsOnly)}
        {/* A plain link: this is a file download, not a page. */}
        <a href="/api/admin/conversations/export" className="ml-auto text-sm text-secondary hover:underline">
          Export all to CSV
        </a>
      </div>

      <form className="flex gap-2 max-w-lg">
        {questionsOnly && <input type="hidden" name="view" value="questions" />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Search by email or text"
          placeholder="Search by email or text"
          className="flex-1 min-w-0 rounded-lg border border-outline bg-slate text-chalk placeholder:text-chalk/50 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-full border border-outline px-4 text-sm text-chalk hover:bg-slate-high">
          Search
        </button>
      </form>

      {questionsOnly ? <Questions rows={await listQuestions(db, q)} /> : <Chats rows={await listConversations(db, q)} />}
    </main>
  );
}

function Empty() {
  return <p className="text-sm text-chalk/60">Nothing here yet.</p>;
}

function Chats({ rows }: { rows: Awaited<ReturnType<typeof listConversations>> }) {
  if (rows.length === 0) return <Empty />;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((c) => (
        <li key={c.id}>
          <Link href={`/admin/conversations/${c.id}`} className="block rounded-lg border border-outline bg-slate px-4 py-3 hover:bg-slate-high">
            <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold text-chalk break-all">{c.email}</span>
              <span className="text-chalk/60">
                {c.sent} {Number(c.sent) === 1 ? "message" : "messages"}
              </span>
              {c.strategy && <span className="text-buy">Strategy described</span>}
              <span className="text-chalk/60 sm:ml-auto">{when(c.updated_at)}</span>
            </span>
            {c.first_message && <span className="block text-sm text-chalk/75 mt-1 line-clamp-2 break-words">{c.first_message}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Questions({ rows }: { rows: Awaited<ReturnType<typeof listQuestions>> }) {
  if (rows.length === 0) return <Empty />;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((m) => (
        <li key={m.id}>
          <Link
            href={`/admin/conversations/${m.conversation_id}`}
            className="block rounded-lg border border-outline bg-slate px-4 py-3 hover:bg-slate-high"
          >
            <span className="block text-sm text-chalk whitespace-pre-wrap break-words">{m.content}</span>
            <span className="block text-xs text-chalk/60 mt-1 break-all">
              {m.email} · {when(m.created_at)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
