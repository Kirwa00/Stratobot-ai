import { randomUUID } from "node:crypto";
import { askAssistant, type AssistantReply, type ChatTurn } from "./assistant";
import type { Db } from "./db";
import type { SessionUser } from "./user-auth";

// Chat storage and limits. The visitor's message is saved before the model is
// called, so a question is kept even when the reply fails.

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_PER_USER_PER_DAY = 40;
/** Across everyone: a ceiling on what the chat can cost in a day. */
export const MAX_TOTAL_PER_DAY = 1000;
const HISTORY = 30;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  strategy: string | null;
}

export type SendResult =
  | { ok: true; conversationId: string; message: ChatMessage }
  | { ok: false; error: string; status: number; conversationId?: string };

export async function latestConversation(db: Db, userId: string): Promise<{ id: string; messages: ChatMessage[] } | null> {
  const [c] = await db.query<{ id: string }>(
    `select id from conversations where user_id = $1 order by updated_at desc limit 1`,
    [userId]
  );
  if (!c) return null;
  const rows = await db.query<ChatMessage>(
    `select role, content, strategy from messages where conversation_id = $1 order by id desc limit 100`,
    [c.id]
  );
  return { id: c.id, messages: rows.reverse() };
}

export async function sendMessage(
  db: Db,
  user: SessionUser,
  input: { text: unknown; conversationId?: unknown; page?: unknown },
  ask: (turns: ChatTurn[]) => Promise<AssistantReply> = askAssistant
): Promise<SendResult> {
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text) return { ok: false, error: "Type a message first.", status: 400 };
  if (text.length > MAX_MESSAGE_CHARS)
    return { ok: false, error: `Keep messages under ${MAX_MESSAGE_CHARS.toLocaleString("en")} characters.`, status: 400 };

  const [used] = await db.query<{ mine: string; total: string }>(
    `select count(*) filter (where c.user_id = $1) as mine, count(*) as total
       from messages m join conversations c on c.id = m.conversation_id
      where m.role = 'user' and m.created_at > now() - interval '1 day'`,
    [user.id]
  );
  if (Number(used.mine) >= MAX_PER_USER_PER_DAY)
    return { ok: false, error: "You've reached today's message limit. Come back tomorrow, or start building at /app.", status: 429 };
  if (Number(used.total) >= MAX_TOTAL_PER_DAY)
    return { ok: false, error: "The assistant is very busy today. Try again tomorrow, or start building at /app.", status: 429 };

  let conversationId: string;
  if (typeof input.conversationId === "string") {
    const [own] = await db.query<{ id: string }>(`select id from conversations where id = $1 and user_id = $2`, [
      input.conversationId,
      user.id,
    ]);
    if (!own) return { ok: false, error: "That conversation no longer exists. Start a new one.", status: 404 };
    conversationId = own.id;
  } else {
    conversationId = randomUUID();
    const page = typeof input.page === "string" && input.page.startsWith("/") ? input.page.slice(0, 200) : null;
    await db.query(`insert into conversations (id, user_id, page) values ($1, $2, $3)`, [conversationId, user.id, page]);
  }

  // Sending the same text again after a failed reply is a retry, not a new message.
  const [last] = await db.query<{ id: string; role: string; content: string }>(
    `select id, role, content from messages where conversation_id = $1 order by id desc limit 1`,
    [conversationId]
  );
  let messageId = last?.role === "user" && last.content === text ? last.id : null;
  if (!messageId) {
    const [row] = await db.query<{ id: string }>(
      `insert into messages (conversation_id, role, content, is_question) values ($1, 'user', $2, $3) returning id`,
      [conversationId, text, text.includes("?")]
    );
    messageId = row.id;
    await db.query(`update conversations set updated_at = now() where id = $1`, [conversationId]);
  }

  const recent = await db.query<ChatTurn>(
    `select role, content from messages where conversation_id = $1 order by id desc limit $2`,
    [conversationId, HISTORY]
  );
  const turns = recent.reverse();
  while (turns[0]?.role === "assistant") turns.shift();

  let answer: AssistantReply;
  try {
    answer = await ask(turns.map(({ role, content }) => ({ role, content })));
  } catch (err) {
    console.error("[chat] no reply", err);
    return { ok: false, error: "I couldn't answer just now. Please try again.", status: 502, conversationId };
  }

  await db.query(`update messages set is_question = $2 where id = $1`, [messageId, answer.isQuestion]);
  await db.query(`insert into messages (conversation_id, role, content, strategy) values ($1, 'assistant', $2, $3)`, [
    conversationId,
    answer.reply,
    answer.strategy,
  ]);
  await db.query(`update conversations set updated_at = now(), strategy = coalesce($2, strategy) where id = $1`, [
    conversationId,
    answer.strategy,
  ]);
  return { ok: true, conversationId, message: { role: "assistant", content: answer.reply, strategy: answer.strategy } };
}
