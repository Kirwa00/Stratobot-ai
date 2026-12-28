import { Resend } from "resend";

// Outgoing email, through Resend (RESEND_API_KEY, with the domain verified).

export async function sendLoginCode(email: string, code: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY is not set");
    console.log(`[sign-in] development code for ${email}: ${code}`);
    return;
  }
  const { error } = await new Resend(key).emails.send({
    from: process.env.EMAIL_FROM || "StratoBot <login@stratobot.trade>",
    to: email,
    subject: `${code} is your StratoBot code`,
    text: `Your StratoBot sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, ignore this email.`,
  });
  if (error) throw new Error(`Resend: ${error.message}`);
}
