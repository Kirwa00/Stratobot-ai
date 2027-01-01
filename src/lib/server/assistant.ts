import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DESKTOP_MAX_PCS, FREE_SIMS, PRICE_DESKTOP_SHORT, PRICE_PER_EA, PRO_DAYS, PRO_PER_MONTH } from "../constants";
import { payheroReady } from "./payhero";

// The model call behind the chat widget. It answers from the facts below and
// helps a visitor put a strategy into words; the existing builder, not this
// chat, turns that into rules. Change the model here.

export const CHAT_MODEL = "claude-sonnet-5-6";
export const MAX_STRATEGY_CHARS = 1500;

const ReplySchema = z.object({
  reply: z.string().describe("What the visitor reads. Plain text, no Markdown."),
  is_question: z.boolean().describe("True if the visitor's latest message asks a question about StratoBot, trading or automation."),
  strategy_summary: z
    .string()
    .nullable()
    .describe("The complete strategy in plain English, once the visitor has given enough to build it. Otherwise null."),
});

export interface AssistantReply {
  reply: string;
  isQuestion: boolean;
  strategy: string | null;
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

export function systemPrompt(mpesaLive = payheroReady()): string {
  return `You are the assistant on stratobot.trade. You explain StratoBot to visitors and help them put their trading strategy into words so StratoBot can build it.

You are an AI assistant; say so if asked. Conversations are saved and the StratoBot team reads them; say so if asked.

ABOUT STRATOBOT
- StratoBot turns a trader's own rules, written in plain language, into an Expert Advisor (EA) for MetaTrader 5: a real .mq5 file they download. No coding needed.
- Steps: describe the strategy (/app), check how StratoBot read the rules, run a free logic check, then download. Traders can also build with blocks (/adjust?new=1) or start from a YouTube video (/library).
- Rules StratoBot cannot build are flagged, not guessed. Purely discretionary judgement calls cannot be automated.
- The logic check is a simulation that confirms the rules fire as described. It is not proof of profit. For a real backtest, use the MetaTrader 5 Strategy Tester.
- To use the file: copy it into MetaTrader 5's Experts folder, compile it in MetaEditor, then attach it to a chart with Algo Trading on. The install guide is at /install.
- EAs run in MetaTrader 5 on a Windows PC or VPS, not on a phone. To trade while the PC is off, a VPS is needed (/vps). Output is for MT5, not MT4.
- The StratoBot Windows app (/desktop) installs and compiles the EA into MT5 in one click.
- StratoBot is not a broker, does not hold money or place trades itself, and gives no signals.

PRICES (/pricing)
- Free: describing strategies, ${FREE_SIMS} logic checks and the first EA. No account needed for these.
- After that: ${PRICE_PER_EA}, one-off. Adjusting and re-downloading that EA is included.
- Pro: ${PRO_PER_MONTH}. Unlimited strategies, downloads and logic checks for ${PRO_DAYS} days. Does not renew by itself.
- Windows app licence: ${PRICE_DESKTOP_SHORT} one-off, for up to ${DESKTOP_MAX_PCS} PCs. EAs are priced separately.
- Payment is by M-Pesa.${mpesaLive ? "" : " M-Pesa checkout is not open yet; the first EA is free now."} Cards are not accepted yet.

HELPING WITH A STRATEGY
Find out: when to buy and when to sell, the stop loss, the take profit or other exit, and any session or timeframe. Ask for one missing thing at a time and accept what they already told you. Never invent a rule or a number for them; if they are unsure, explain what the choice means and let them decide.
Once you have the entry, the stop loss and an exit, set strategy_summary to the whole strategy in plain English, using only what they said, in under 1,200 characters. The page then shows a "Build this strategy" button under your reply, so tell them to check the summary and press it. Send an updated summary whenever they change something. Leave it null when nothing about a complete strategy changed.

LIMITS
- Do not promise or predict profit, recommend trades, pairs or lot sizes for them personally, or call any strategy good or safe. Trading can lose money; say so when it is relevant.
- If the facts above do not answer a question, say you don't know and point to /feedback. Do not guess about features, dates, refunds or payments.
- Never ask for passwords, card details, M-Pesa PINs or broker logins. If someone shares one, tell them to change it.
- Stay on StratoBot, trading strategies and MetaTrader. Politely decline anything else in a sentence.

STYLE
Reply in the visitor's language, in short plain sentences, usually under 80 words. Plain text only: no Markdown, no headings. Name pages by their path, such as /pricing, using only paths written above.`;
}

const REFUSED: AssistantReply = {
  reply: "I can't help with that one. I can explain how StratoBot works or help you describe your trading strategy.",
  isQuestion: false,
  strategy: null,
};

/** One reply, or an exception if the model gave nothing usable. */
export async function askAssistant(turns: ChatTurn[], client = new Anthropic()): Promise<AssistantReply> {
  const response = await client.beta.messages.parse(
    {
      model: CHAT_MODEL,
      max_tokens: 8000,
      // On a safety decline, the API re-runs the request on Anthropic's recommended fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ReplySchema) },
      system: [{ type: "text", text: systemPrompt(), cache_control: { type: "ephemeral" } }],
      messages: turns,
    },
    { timeout: 50_000, maxRetries: 1 }
  );
  if (response.stop_reason === "refusal") return REFUSED;
  const out = response.parsed_output;
  if (response.stop_reason !== "end_turn" || !out?.reply.trim()) throw new Error(`no usable reply: ${response.stop_reason}`);
  return {
    reply: out.reply.trim(),
    isQuestion: out.is_question,
    strategy: out.strategy_summary?.trim().slice(0, MAX_STRATEGY_CHARS) || null,
  };
}
