import { SITE_URL } from "../seo";
import { getConversation, type ConversationRow, type TranscriptMessage } from "./admin-chat";
import { getDb, type Db } from "./db";
import { sendEmail, type Email } from "./email";
import { normalizeEmail } from "./user-auth";

// Emails the owner (TRANSCRIPT_EMAIL) a transcript once a chat has been quiet
// for a while. Nothing runs between requests on Vercel, so site visits prompt
// the check (/api/auth/me) and a daily cron (vercel.json) catches the rest.

export const QUIET_MINUTES = 30;
const PER_SWEEP = 10;
const SWEEP_EVERY_MS = 10 * 60_000;

const when = (s: string) =>
  new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });

export function transcriptEmail(to: string, c: ConversationRow, messages: TranscriptMessage[], continued: boolean): Email {
  const lines = messages.map((m) => `${m.role === "user" ? "VISITOR" : "STRATOBOT"} (${when(m.created_at)})\n${m.content}`);
  return {
    to,
    // Replying to the transcript writes to the visitor.
    replyTo: c.email,
    subject: `StratoBot chat with ${c.email}${continued ? " (continued)" : ""}`,
    text: [
      `Visitor: ${c.email}\nStarted: ${when(c.created_at)} (Nairobi)${c.page ? ` on ${c.page}` : ""}`,
      ...(c.strategy ? [`STRATEGY\n${c.strategy}`] : []),
      ...lines,
      `Open in admin: ${SITE_URL}/admin/conversations/${c.id}\nReplying to this email writes to the visitor.`,
    ].join("\n\n"),
  };
}

/** Send every transcript that is due. Each is claimed first, so parallel sweeps don't send it twice. */
export async function sendDueTranscripts(deps: { db?: Db | null; send?: (email: Email) => Promise<void> } = {}): Promise<number> {
  const to = normalizeEmail(process.env.TRANSCRIPT_EMAIL);
  if (!to) return 0;
  const db = deps.db === undefined ? await getDb() : deps.db;
  if (!db) return 0;
  const due = await db.query<{ id: string; emailed_to: string; newest: string }>(
    `select c.id, c.emailed_to, max(m.id) as newest
       from conversations c join messages m on m.conversation_id = c.id
      where c.updated_at < now() - ($1 || ' minutes')::interval
      group by c.id having max(m.id) > c.emailed_to
      order by c.updated_at limit $2`,
    [String(QUIET_MINUTES), PER_SWEEP]
  );
  let sent = 0;
  for (const d of due) {
    const claimed = await db.query(`update conversations set emailed_to = $2 where id = $1 and emailed_to = $3 returning id`, [
      d.id,
      d.newest,
      d.emailed_to,
    ]);
    if (claimed.length === 0) continue;
    try {
      const found = await getConversation(db, d.id);
      if (!found) continue;
      await (deps.send ?? sendEmail)(transcriptEmail(to, found.conversation, found.messages, Number(d.emailed_to) > 0));
      sent++;
    } catch (err) {
      // Give the claim back so the next sweep tries again, and stop: the next send would likely fail too.
      console.error("[transcripts] not sent", err);
      await db.query(`update conversations set emailed_to = $2 where id = $1 and emailed_to = $3`, [d.id, d.emailed_to, d.newest]);
      break;
    }
  }
  return sent;
}

let lastSweep = 0;

/** At most one sweep per server instance every ten minutes, whatever the traffic. */
export async function sweepIfDue(): Promise<void> {
  if (!process.env.TRANSCRIPT_EMAIL || Date.now() - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = Date.now();
  try {
    await sendDueTranscripts();
  } catch (err) {
    console.error("[transcripts] sweep failed", err);
  }
}
