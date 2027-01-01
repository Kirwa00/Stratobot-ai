import type { ReactNode } from "react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Privacy — StratoBot AI",
  description: "What StratoBot saves when you sign in, chat, build a strategy or pay, who processes it, and how to have it deleted.",
  path: "/privacy",
});

// Describes what the code does today. Update it whenever a feature starts
// saving something new or a new company starts processing it.
const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: "When you sign in and chat",
    body: "We save your email address, your messages, the assistant's replies, any strategy summary, the page you started on and the times. The StratoBot team reads conversations, and gets a copy by email, to answer questions and improve the product. Please don't share passwords, card details, M-Pesa PINs or broker logins in the chat.",
  },
  {
    title: "When you build a strategy",
    body: "Your strategy is saved in your own browser. The text you type, or the video link you give, is sent to our server and to our AI provider so it can be turned into rules. You don't need an account for this.",
  },
  {
    title: "When you pay",
    body: "We save the phone number, amount, M-Pesa receipt and the name of the strategy you bought. We never see your M-Pesa PIN.",
  },
  {
    title: "When you use the site",
    body: "We record basic activity, such as a strategy being built or an EA downloaded, with a random ID for your browser. This doesn't include your strategy text. If you ask for a sign-in code, we keep a scrambled form of your IP address for a short time to stop abuse. A sign-in cookie keeps you signed in for up to 30 days.",
  },
  {
    title: "Companies that process this for us",
    body: "Vercel (hosting and site statistics), Neon (database), Anthropic (the AI behind the assistant and strategy reader), Resend and Google (email) and PayHero (M-Pesa payments). They may process data outside Kenya. We don't sell your data.",
  },
  {
    title: "How long we keep it, and your choices",
    body: (
      <>
        We keep your account and conversations until you ask us to delete them. You can ask for a copy of your data, a
        correction or deletion by sending a message from the{" "}
        <Link href="/feedback" className="text-secondary hover:underline">
          feedback page
        </Link>
        . Use the email address you signed in with so we can find your account. In Kenya, you can also complain to the
        Office of the Data Protection Commissioner.
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <div className="flex flex-col flex-1">
      <Header back title="Privacy" />
      <main className="flex-1 px-4 py-6 pb-24 flex flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl text-chalk mb-2">Privacy</h1>
          <p className="text-sm text-chalk/70 leading-relaxed">
            What StratoBot saves, why, and how to have it deleted. Last updated 1 January 2027.
          </p>
        </div>
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h2 className="font-display text-xl text-chalk mb-1.5">{s.title}</h2>
            <p className="text-sm text-chalk/80 leading-relaxed">{s.body}</p>
          </section>
        ))}
      </main>
    </div>
  );
}
