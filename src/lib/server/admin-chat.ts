import type { Db } from "./db";

// What /admin/conversations reads: conversations, visitor questions, export and deletion.

export interface ConversationRow {
  id: string;
  user_id: string;
  email: string;
  created_at: string;
  updated_at: string;
  page: string | null;
  strategy: string | null;
  sent: string;
  first_message: string | null;
}

export interface TranscriptMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  is_question: boolean;
  created_at: string;
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

const LIST = `select c.*, u.email,
    (select count(*) from messages m where m.conversation_id = c.id and m.role = 'user') as sent,
    (select content from messages m where m.conversation_id = c.id order by m.id limit 1) as first_message
  from conversations c join users u on u.id = c.user_id`;

export function listConversations(db: Db, q = "", limit = 200): Promise<ConversationRow[]> {
  return db.query<ConversationRow>(
    `${LIST} where $1 = '' or u.email ilike $2
        or exists (select 1 from messages m where m.conversation_id = c.id and m.content ilike $2)
      order by c.updated_at desc limit $3`,
    [q, like(q), limit]
  );
}

export async function getConversation(db: Db, id: string): Promise<{ conversation: ConversationRow; messages: TranscriptMessage[] } | null> {
  const [conversation] = await db.query<ConversationRow>(`${LIST} where c.id = $1`, [id]);
  if (!conversation) return null;
  const messages = await db.query<TranscriptMessage>(
    `select id, role, content, is_question, created_at from messages where conversation_id = $1 order by id`,
    [id]
  );
  return { conversation, messages };
}

export interface QuestionRow {
  id: string;
  conversation_id: string;
  email: string;
  content: string;
  created_at: string;
}

export function listQuestions(db: Db, q = "", limit = 300): Promise<QuestionRow[]> {
  return db.query<QuestionRow>(
    `select m.id, m.conversation_id, u.email, m.content, m.created_at
       from messages m join conversations c on c.id = m.conversation_id join users u on u.id = c.user_id
      where m.role = 'user' and m.is_question and ($1 = '' or u.email ilike $2 or m.content ilike $2)
      order by m.id desc limit $3`,
    [q, like(q), limit]
  );
}

/** Remove a visitor: account, sign-in codes, conversations and messages. */
export async function deleteVisitor(db: Db, userId: string): Promise<boolean> {
  const [user] = await db.query<{ email: string }>(`delete from users where id = $1 returning email`, [userId]);
  if (!user) return false;
  await db.query(`delete from login_codes where email = $1`, [user.email]);
  return true;
}

/** Quote a CSV cell. A leading = + - @ would run as a formula in Excel or Sheets, so it is escaped. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function conversationsCsv(db: Db): Promise<string> {
  const rows = await db.query<Record<string, unknown>>(
    `select m.created_at, u.email, c.id as conversation, c.page, m.role, m.is_question, m.content, m.strategy
       from messages m join conversations c on c.id = m.conversation_id join users u on u.id = c.user_id
      order by c.created_at desc, c.id, m.id`
  );
  const lines = rows.map((r) =>
    [r.created_at, r.email, r.conversation, r.page, r.role === "user" ? "visitor" : "bot", r.is_question ? "yes" : "", r.content, r.strategy]
      .map(csvCell)
      .join(",")
  );
  return ["time_utc,email,conversation,started_on_page,from,question,message,strategy_summary", ...lines].join("\r\n");
}
