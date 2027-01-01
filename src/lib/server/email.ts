import { Resend } from "resend";

// Outgoing email, through Resend (RESEND_API_KEY, with the domain verified).
// Without a key, development prints the email instead.

export interface Email {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export async function sendEmail(email: Email): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY is not set");
    console.log(`[email] to ${email.to}: ${email.subject}\n${email.text}`);
    return;
  }
  const { error } = await new Resend(key).emails.send({
    from: process.env.EMAIL_FROM || "StratoBot <login@stratobot.trade>",
    ...email,
  });
  if (error) throw new Error(`Resend: ${error.message}`);
}

export function sendLoginCode(email: string, code: string): Promise<void> {
  return sendEmail({
    to: email,
    subject: `${code} is your StratoBot code`,
    text: `Your StratoBot sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, ignore this email.`,
  });
}
