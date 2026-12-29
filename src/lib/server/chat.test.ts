import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { conversationsCsv, csvCell, deleteVisitor, getConversation, listConversations, listQuestions } from "./admin-chat";
import { systemPrompt, type AssistantReply, type ChatTurn } from "./assistant";
import { MAX_PER_USER_PER_DAY, latestConversation, sendMessage } from "./chat";
import { getDb, resetDbForTests, type Db } from "./db";
import { chatReady, createUserSession, finishSignIn, normalizeEmail, readUserSession, startSignIn, userFromCookie } from "./user-auth";

let db: Db;
beforeEach(async () => {
  process.env.LOCAL_DB_DIR = "memory://";
  process.env.SESSION_SECRET = "test-secret";
  resetDbForTests();
  db = (await getDb())!;
});

async function code(email: string, ip = "1.1.1.1") {
  let sent = "";
  const r = await startSignIn({ email, ip }, { db, send: async (_to, c) => void (sent = c) });
  return { r, sent };
}
async function signIn(email: string) {
  const { sent } = await code(email);
  const r = await finishSignIn({ email, code: sent }, { db });
  assert.ok(r.ok);
  return r;
}
const wrong = (c: string) => (c === "000000" ? "111111" : "000000");
const reply = (over: Partial<AssistantReply> = {}) => async () => ({ reply: "Hello", isQuestion: false, strategy: null, ...over });

test("a code signs in once, and the same email keeps the same account", async () => {
  const { r, sent } = await code(" Trader@Example.com ");
  assert.equal(r.ok, true);
  const a = await finishSignIn({ email: "trader@example.com", code: sent }, { db });
  assert.ok(a.ok);
  assert.equal(a.user.email, "trader@example.com");
  assert.deepEqual(await userFromCookie(a.cookie, db), a.user);
  assert.equal((await finishSignIn({ email: "trader@example.com", code: sent }, { db })).ok, false);
  assert.equal((await signIn("trader@example.com")).user.id, a.user.id);
  const stored = await db.query<{ code_hash: string }>(`select code_hash from login_codes`);
  assert.ok(stored.every((s) => !s.code_hash.includes(sent)));
});

test("a code stops working after five wrong guesses, on expiry, or for another email", async () => {
  const { sent } = await code("a@example.com");
  assert.equal((await finishSignIn({ email: "b@example.com", code: sent }, { db })).ok, false);
  for (let i = 0; i < 5; i++) assert.equal((await finishSignIn({ email: "a@example.com", code: wrong(sent) }, { db })).ok, false);
  assert.equal((await finishSignIn({ email: "a@example.com", code: sent }, { db })).ok, false);

  const c = await code("c@example.com");
  await db.query(`update login_codes set expires_at = now() - interval '1 second' where email = 'c@example.com'`);
  assert.equal((await finishSignIn({ email: "c@example.com", code: c.sent }, { db })).ok, false);
});

test("code requests are limited per email and per address", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await code("a@example.com", `ip-${i}`)).r.ok, true);
  const sixth = await code("a@example.com", "ip-new");
  assert.equal(!sixth.r.ok && sixth.r.status, 429);
  for (let i = 0; i < 30; i++) assert.equal((await code(`u${i}@example.com`, "same")).r.ok, true);
  assert.equal((await code("another@example.com", "same")).r.ok, false);
});

test("invalid emails, forged cookies and expired cookies are refused", async () => {
  for (const bad of ["", "nope", "a@b", "a b@example.com", "a@example.com,b@example.com", "<a@example.com>", null]) assert.equal(normalizeEmail(bad), null);
  const now = Date.now();
  const cookie = createUserSession("user-1", now);
  assert.equal(readUserSession(cookie, now), "user-1");
  assert.equal(readUserSession(cookie.replace("user-1", "user-2"), now), null);
  assert.equal(readUserSession(cookie, now + 31 * 86_400_000), null);
  assert.equal(readUserSession("junk"), null);
});

test("saves the conversation, its questions and the strategy for admin", async () => {
  const { user } = await signIn("a@example.com");
  const first = await sendMessage(db, user, { text: "How much is it", page: "/pricing" }, reply({ isQuestion: true }));
  assert.ok(first.ok);
  let seen: ChatTurn[] = [];
  const second = await sendMessage(db, user, { text: "Buy on EMA cross", conversationId: first.conversationId }, async (turns) => {
    seen = turns;
    return { reply: "Got it", isQuestion: false, strategy: "Buy when the 9 EMA crosses the 21 EMA" };
  });
  assert.ok(second.ok);
  assert.deepEqual(seen.map((t) => t.content), ["How much is it", "Hello", "Buy on EMA cross"]);

  const [row] = await listConversations(db, "A@EXAMPLE");
  assert.equal(row.page, "/pricing");
  assert.equal(Number(row.sent), 2);
  assert.match(row.strategy!, /9 EMA/);
  assert.equal((await listConversations(db, "%")).length, 0);
  assert.deepEqual((await listQuestions(db)).map((m) => m.content), ["How much is it"]);
  assert.equal((await getConversation(db, first.conversationId))!.messages.length, 4);
  assert.equal((await latestConversation(db, user.id))!.messages.at(-1)!.strategy, "Buy when the 9 EMA crosses the 21 EMA");
  assert.equal((await conversationsCsv(db)).split("\r\n").length, 5);
});

test("keeps the question when the model fails, and a retry doesn't duplicate it", async () => {
  const { user } = await signIn("a@example.com");
  const failed = await sendMessage(db, user, { text: "Does it work on MT4?" }, async () => {
    throw new Error("down");
  });
  assert.ok(!failed.ok && failed.conversationId);
  assert.equal((await listQuestions(db)).length, 1);
  const again = await sendMessage(db, user, { text: "Does it work on MT4?", conversationId: failed.conversationId }, reply({ isQuestion: true }));
  assert.ok(again.ok);
  assert.equal((await getConversation(db, again.conversationId))!.messages.length, 2);
});

test("one visitor can't write to or see another's conversation", async () => {
  const a = await signIn("a@example.com");
  const b = await signIn("b@example.com");
  const chat = await sendMessage(db, a.user, { text: "private" }, reply());
  assert.ok(chat.ok);
  const r = await sendMessage(db, b.user, { text: "hi", conversationId: chat.conversationId }, reply());
  assert.equal(!r.ok && r.status, 404);
  assert.equal(await latestConversation(db, b.user.id), null);
});

test("messages are limited in length and per day", async () => {
  const { user } = await signIn("a@example.com");
  assert.equal((await sendMessage(db, user, { text: "x".repeat(2001) }, reply())).ok, false);
  assert.equal((await sendMessage(db, user, { text: "  " }, reply())).ok, false);
  let conversationId: string | undefined;
  for (let i = 0; i < MAX_PER_USER_PER_DAY; i++) {
    const r = await sendMessage(db, user, { text: `m${i}`, conversationId }, reply());
    assert.ok(r.ok);
    conversationId = r.conversationId;
  }
  const over = await sendMessage(db, user, { text: "one more", conversationId }, reply());
  assert.equal(!over.ok && over.status, 429);
});

test("deleting a visitor removes everything and signs them out", async () => {
  const { user, cookie } = await signIn("a@example.com");
  await sendMessage(db, user, { text: "hello" }, reply());
  assert.equal(await deleteVisitor(db, user.id), true);
  for (const t of ["users", "conversations", "messages", "login_codes"]) assert.equal((await db.query(`select 1 from ${t}`)).length, 0, t);
  assert.equal(await userFromCookie(cookie, db), null);
});

test("the chat is only offered when everything it needs is configured", () => {
  const env = process.env as Record<string, string | undefined>;
  const names = ["NODE_ENV", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "SESSION_SECRET", "DATABASE_URL"];
  const saved = names.map((n) => env[n]);
  for (const n of names) env[n] = "x";
  env.NODE_ENV = "production";
  assert.equal(chatReady(), true);
  for (const n of names.slice(1)) {
    delete env[n];
    assert.equal(chatReady(), false, n);
    env[n] = "x";
  }
  names.forEach((n, i) => (saved[i] === undefined ? delete env[n] : (env[n] = saved[i])));
});

test("CSV cells can't run as spreadsheet formulas", () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell("a, b"), `"a, b"`);
  assert.equal(csvCell(null), `""`);
});

test("the assistant's prices come from the site's own constants", () => {
  assert.match(systemPrompt(false), /KES 1,000 per EA/);
  assert.match(systemPrompt(false), /not open yet/);
  assert.doesNotMatch(systemPrompt(true), /not open yet/);
});
