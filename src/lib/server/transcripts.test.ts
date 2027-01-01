import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { sendMessage } from "./chat";
import { getDb, resetDbForTests, type Db } from "./db";
import type { Email } from "./email";
import { sendDueTranscripts } from "./transcripts";

let db: Db;
let sent: Email[];
const send = async (e: Email) => void sent.push(e);
const user = { id: "u1", email: "trader@example.com" };
const say = (text: string, conversationId?: string) =>
  sendMessage(db, user, { text, conversationId, page: "/pricing" }, async () => ({ reply: `Re: ${text}`, isQuestion: true, strategy: null }));
const goQuiet = () => db.query(`update conversations set updated_at = now() - interval '31 minutes'`);

beforeEach(async () => {
  process.env.LOCAL_DB_DIR = "memory://";
  process.env.TRANSCRIPT_EMAIL = "owner@example.com";
  resetDbForTests();
  db = (await getDb())!;
  sent = [];
  await db.query(`insert into users (id, email) values ($1, $2)`, [user.id, user.email]);
});

test("emails a chat once it goes quiet, once, and again only if it continues", async () => {
  const r = await say("How much is it?");
  assert.ok(r.ok);
  assert.equal(await sendDueTranscripts({ db, send }), 0);
  await goQuiet();
  assert.equal(await sendDueTranscripts({ db, send }), 1);
  assert.equal(sent[0].to, "owner@example.com");
  assert.equal(sent[0].replyTo, "trader@example.com");
  for (const part of ["How much is it?", "Re: How much is it?", "/pricing", `/admin/conversations/${r.conversationId}`]) assert.ok(sent[0].text.includes(part), part);
  assert.equal(await sendDueTranscripts({ db, send }), 0);

  await say("One more thing", r.conversationId);
  await goQuiet();
  assert.equal(await sendDueTranscripts({ db, send }), 1);
  assert.match(sent[1].subject, /continued/);
});

test("parallel sweeps send a transcript once", async () => {
  await say("hi");
  await goQuiet();
  await Promise.all([sendDueTranscripts({ db, send }), sendDueTranscripts({ db, send }), sendDueTranscripts({ db, send })]);
  assert.equal(sent.length, 1);
});

test("a failed send is retried, and nothing is sent without an address", async () => {
  await say("hi");
  await goQuiet();
  const fail = async () => {
    throw new Error("down");
  };
  assert.equal(await sendDueTranscripts({ db, send: fail }), 0);
  delete process.env.TRANSCRIPT_EMAIL;
  assert.equal(await sendDueTranscripts({ db, send }), 0);
  process.env.TRANSCRIPT_EMAIL = "owner@example.com";
  assert.equal(await sendDueTranscripts({ db, send }), 1);
});
