import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { databaseMode, getDb, type Db } from "./db";
import { sendLoginCode } from "./email";

// Visitor sign-in: a 6-digit code sent by email, then a signed session cookie.
// Separate from admin sign-in (admin-auth.ts): a visitor session never opens
// /admin. Codes are stored as keyed hashes, expire, and allow few guesses.

export const USER_COOKIE = "sb_user";
export const USER_SESSION_DAYS = 30;
export const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_EMAIL_PER_HOUR = 5;
// Generous, because mobile networks put many people behind one address.
const MAX_CODES_PER_IP_PER_HOUR = 30;

export interface SessionUser {
  id: string;
  email: string;
}

function secret(): string | null {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  return process.env.NODE_ENV === "production" ? null : "local-development-only";
}

function hmac(purpose: string, data: string): string {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET is not set");
  return createHmac("sha256", key).update(`${purpose}:${data}`).digest("hex");
}

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Everything sign-in needs is present. */
export function signInReady(): boolean {
  return Boolean(secret()) && (Boolean(process.env.RESEND_API_KEY) || process.env.NODE_ENV !== "production");
}

/** Sign-in, the AI and the database are all configured, so the chat can be offered. */
export function chatReady(): boolean {
  return signInReady() && Boolean(process.env.ANTHROPIC_API_KEY) && databaseMode() !== "none";
}

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[a-z0-9-]{2,}$/.test(email) ? email : null;
}

type Fail = { ok: false; error: string; status: number };
const NOT_READY: Fail = { ok: false, error: "Sign-in isn't switched on yet.", status: 503 };

export async function startSignIn(
  input: { email: unknown; ip: string },
  deps: { db?: Db | null; send?: (email: string, code: string) => Promise<void> } = {}
): Promise<{ ok: true } | Fail> {
  if (!signInReady()) return NOT_READY;
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, error: "Enter a valid email address.", status: 400 };
  const db = deps.db === undefined ? await getDb() : deps.db;
  if (!db) return NOT_READY;

  const ipHash = hmac("ip", input.ip);
  const [recent] = await db.query<{ by_email: string; by_ip: string }>(
    `select count(*) filter (where email = $1) as by_email, count(*) filter (where ip_hash = $2) as by_ip
       from login_codes where created_at > now() - interval '1 hour'`,
    [email, ipHash]
  );
  if (Number(recent.by_email) >= MAX_CODES_PER_EMAIL_PER_HOUR || Number(recent.by_ip) >= MAX_CODES_PER_IP_PER_HOUR) {
    return { ok: false, error: "Too many codes requested. Try again in an hour.", status: 429 };
  }

  await db.query(`delete from login_codes where created_at < now() - interval '1 day'`);
  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.query(
    `insert into login_codes (id, email, ip_hash, code_hash, expires_at)
     values ($1, $2, $3, $4, now() + ($5 || ' minutes')::interval)`,
    [id, email, ipHash, hmac("code", `${id}:${code}`), String(CODE_MINUTES)]
  );
  try {
    await (deps.send ?? sendLoginCode)(email, code);
  } catch (err) {
    console.error("[sign-in] code not sent", err);
    return { ok: false, error: "We couldn't send the email. Check the address and try again.", status: 502 };
  }
  return { ok: true };
}

const WRONG: Fail = { ok: false, error: "That code is wrong or has expired.", status: 401 };

/** Check the newest code for this email. Each guess is counted before it is compared. */
export async function finishSignIn(
  input: { email: unknown; code: unknown },
  deps: { db?: Db | null } = {}
): Promise<{ ok: true; user: SessionUser; cookie: string } | Fail> {
  if (!signInReady()) return NOT_READY;
  const email = normalizeEmail(input.email);
  const code = typeof input.code === "string" ? input.code.replace(/\s/g, "") : "";
  if (!email || !/^\d{6}$/.test(code)) return WRONG;
  const db = deps.db === undefined ? await getDb() : deps.db;
  if (!db) return NOT_READY;

  const [row] = await db.query<{ id: string; code_hash: string }>(
    `update login_codes set attempts = attempts + 1
      where id = (select id from login_codes where email = $1 order by created_at desc limit 1)
        and used_at is null and expires_at > now() and attempts < $2
      returning id, code_hash`,
    [email, MAX_ATTEMPTS]
  );
  if (!row || !equal(row.code_hash, hmac("code", `${row.id}:${code}`))) return WRONG;
  const used = await db.query(`update login_codes set used_at = now() where id = $1 and used_at is null returning id`, [row.id]);
  if (used.length === 0) return WRONG;

  const [user] = await db.query<SessionUser>(
    `insert into users (id, email) values ($1, $2)
     on conflict (email) do update set last_seen_at = now() returning id, email`,
    [randomUUID(), email]
  );
  return { ok: true, user, cookie: createUserSession(user.id) };
}

export function createUserSession(userId: string, now = Date.now()): string {
  const body = `${userId}.${now + USER_SESSION_DAYS * 86_400_000}`;
  return `${body}.${hmac("session", body)}`;
}

/** The user id in a valid, unexpired cookie. */
export function readUserSession(cookie: string | undefined, now = Date.now()): string | null {
  if (!cookie || !secret()) return null;
  const [id, exp, sig, extra] = cookie.split(".");
  if (!id || !exp || !sig || extra !== undefined || !/^\d+$/.test(exp) || Number(exp) < now) return null;
  return equal(sig, hmac("session", `${id}.${exp}`)) ? id : null;
}

/** The signed-in visitor. Looked up each time, so deleting a user signs them out. */
export async function userFromCookie(cookie: string | undefined, db: Db): Promise<SessionUser | null> {
  const id = readUserSession(cookie);
  if (!id) return null;
  const [user] = await db.query<SessionUser>(`select id, email from users where id = $1`, [id]);
  return user ?? null;
}
