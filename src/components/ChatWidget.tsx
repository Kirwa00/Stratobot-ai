"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/Button";
import { SignInForm } from "@/components/SignInForm";
import { setSignedOut, useAuth, useChatAvailable } from "@/lib/auth";
import { useStrategyStore } from "@/lib/store";

// The StratoBot assistant, on every page except admin and sign-in. Signed-in
// visitors only; replies come from /api/chat, which also saves the conversation.

type Message = { role: "user" | "assistant"; content: string; strategy?: string | null };

const MAX_CHARS = 2000;
const STARTERS = ["What does StratoBot do?", "Help me describe my strategy", "What does it cost?"];

// Pages with a sticky action bar at the bottom: keep the button above it.
const BOTTOM_BAR = ["/app", "/readback", "/adjust", "/simulate", "/backtest", "/unlock", "/download", "/library"];

// Paths the assistant may name; only these become links.
const LINKS = /(\/(?:app|pricing|library|install|vps|desktop|feedback|faq|privacy)(?![\w/-])|\/adjust\?new=1)/;

function WithLinks({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  return text.split(LINKS).map((part, i) =>
    i % 2 ? (
      <Link key={i} href={part} onClick={onNavigate} className="text-secondary underline underline-offset-2">
        {part}
      </Link>
    ) : (
      part
    )
  );
}

export function ChatWidget() {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const available = useChatAvailable();
  if (!available || path.startsWith("/admin") || path === "/login") return null;
  const raised = BOTTOM_BAR.some((r) => path === r || path.startsWith(`${r}/`));

  function close() {
    setOpen(false);
    // The button is back in the page after this render.
    requestAnimationFrame(() => launcher.current?.focus());
  }

  return open ? (
    <ChatPanel path={path} onClose={close} />
  ) : (
    <button
      ref={launcher}
      type="button"
      onClick={() => setOpen(true)}
      className={`fixed right-4 z-40 inline-flex items-center gap-2 rounded-full bg-signal text-on-signal shadow-lift px-4 min-h-[48px] text-sm font-semibold hover:bg-signal-dim ${raised ? "bottom-24" : "bottom-4"}`}
    >
      <span className="material-symbols-outlined" aria-hidden="true">
        forum
      </span>
      Ask StratoBot
    </button>
  );
}

function ChatPanel({ path, onClose }: { path: string; onClose: () => void }) {
  const auth = useAuth();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") onClose();
  }

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="StratoBot assistant"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed z-50 inset-x-0 bottom-0 h-[85dvh] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[390px] sm:h-[min(620px,calc(100dvh-2rem))] flex flex-col rounded-t-2xl sm:rounded-2xl border border-outline bg-ink shadow-lift overflow-hidden focus:outline-none"
    >
      {auth.status === "signed-in" ? (
        <Conversation key={auth.email} path={path} onClose={onClose} />
      ) : (
        <>
          <PanelHeader onClose={onClose} />
          <div className="flex-1 overflow-y-auto px-4 py-6">
            {auth.status === "loading" ? (
              <p className="text-sm text-chalk/60">Loading…</p>
            ) : (
              <>
                <h2 className="font-display text-xl text-chalk mb-2">Got a question or a strategy?</h2>
                <p className="text-sm text-chalk/70 leading-relaxed mb-5">
                  Ask how StratoBot works, or get help putting your trading rules into words. Sign in with your email to
                  start.
                </p>
                <SignInForm />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PanelHeader({ onClose, onNew }: { onClose: () => void; onNew?: () => void }) {
  const icon = "material-symbols-outlined p-2 rounded-md text-chalk/70 hover:bg-slate-high";
  return (
    <div className="flex items-center gap-1 pl-4 pr-2 h-14 border-b border-outline shrink-0">
      <p className="font-display text-lg text-chalk mr-auto">StratoBot assistant</p>
      {onNew && (
        <button type="button" onClick={onNew} aria-label="New conversation" title="New conversation" className={icon}>
          edit_square
        </button>
      )}
      <button type="button" onClick={onClose} aria-label="Close chat" className={icon}>
        close
      </button>
    </div>
  );
}

function Conversation({ path, onClose }: { path: string; onClose: () => void }) {
  const router = useRouter();
  const { startFromPrompt, parsing, strategy } = useStrategyStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/chat")
      .then(async (res) => {
        if (res.status === 401) return setSignedOut();
        if (!res.ok) throw new Error(String(res.status));
        const { conversation } = (await res.json()) as { conversation: { id: string; messages: Message[] } | null };
        if (!live || !conversation) return;
        setConversationId(conversation.id);
        setMessages(conversation.messages);
      })
      .catch(() => live && setError("Couldn't load your last conversation. You can still start a new one."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, sending, error, loading]);

  // The last message has no reply yet (the model failed, or the page was closed).
  const unanswered = !sending && messages.at(-1)?.role === "user" ? messages.at(-1)!.content : null;

  async function send(value: string) {
    const content = value.trim();
    if (!content || sending || loading) return;
    setSending(true);
    setError(null);
    // Sending the unanswered message again is a retry: it's already shown, and the server won't save it twice.
    if (content !== unanswered) setMessages((m) => [...m, { role: "user", content }]);
    setText("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: content, conversationId, page: path }),
      });
      if (res.status === 401) return setSignedOut();
      const data = (await res.json()) as { conversationId?: string; message?: Message; error?: string };
      if (data.conversationId) setConversationId(data.conversationId);
      if (res.ok && data.message) setMessages((m) => [...m, data.message!]);
      else setError(data.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Couldn't reach StratoBot. Check your connection and try again.");
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }

  function startNew() {
    setConversationId(null);
    setMessages([]);
    setError(null);
    input.current?.focus();
  }

  async function build(summary: string) {
    await startFromPrompt(summary);
    onClose();
    router.push("/readback");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(text);
    }
  }

  const lastStrategy = messages.findLastIndex((m) => m.strategy);

  return (
    <>
      <PanelHeader onClose={onClose} onNew={messages.length > 0 && !sending ? startNew : undefined} />

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <p className="text-sm text-chalk/60">Loading…</p>
        ) : (
          messages.length === 0 && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-chalk/80 leading-relaxed">
                Hi, I&apos;m StratoBot&apos;s AI assistant. I can explain how it works or help you put your trading strategy
                into words.
              </p>
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="self-start text-left text-sm text-chalk border border-outline rounded-lg bg-slate px-3 py-2.5 hover:bg-slate-high"
                >
                  {s}
                </button>
              ))}
            </div>
          )
        )}

        <div role="log" aria-live="polite" aria-label="Conversation" className="flex flex-col gap-3">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "self-end max-w-[85%]" : "self-start max-w-[92%]"}>
              <span className="sr-only">{m.role === "user" ? "You: " : "StratoBot: "}</span>
              <p
                className={`rounded-lg px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  m.role === "user" ? "bg-signal text-on-signal" : "bg-slate border border-outline text-chalk"
                }`}
              >
                {m.role === "assistant" ? <WithLinks text={m.content} onNavigate={onClose} /> : m.content}
              </p>
              {m.strategy && i === lastStrategy && (
                <div className="mt-2 rounded-lg border border-outline bg-slate p-3.5">
                  <p className="text-xs font-semibold text-chalk/60 mb-1.5">Your strategy</p>
                  <p className="text-sm text-chalk leading-relaxed whitespace-pre-wrap break-words mb-3">{m.strategy}</p>
                  <Button className="w-full" disabled={parsing} onClick={() => build(m.strategy!)}>
                    {parsing ? "Reading your strategy…" : "Build this strategy"}
                  </Button>
                  {strategy && (
                    <p className="text-xs text-chalk/60 mt-2">This replaces the strategy open in your builder now.</p>
                  )}
                </div>
              )}
            </div>
          ))}
          {sending && <p className="text-sm text-chalk/60">Thinking…</p>}
        </div>

        {error && (
          <p role="alert" className="text-sm text-sell mt-3">
            {error}
          </p>
        )}
        {unanswered && (
          <button type="button" onClick={() => send(unanswered)} className="text-sm text-secondary hover:underline py-2">
            Try again
          </button>
        )}
        <div ref={end} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-outline px-3 pt-3 pb-2 safe-bottom shrink-0">
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={MAX_CHARS}
            aria-label="Your message"
            placeholder="Type your message"
            className="flex-1 resize-none rounded-lg border border-outline bg-slate text-chalk placeholder:text-chalk/50 px-3 py-2 text-base focus:outline-none focus:ring-1 focus:ring-secondary"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!text.trim() || sending || loading}
            className="material-symbols-outlined rounded-full bg-signal text-on-signal w-11 h-11 shrink-0 disabled:opacity-40"
          >
            arrow_upward
          </button>
        </div>
        <p className="text-[11px] text-chalk/60 mt-2 leading-snug">
          AI can make mistakes. Chats are saved and read by our team.{" "}
          <Link href="/privacy" onClick={onClose} className="underline underline-offset-2">
            Privacy
          </Link>
        </p>
      </form>
    </>
  );
}
