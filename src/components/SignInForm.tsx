"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { setSignedIn } from "@/lib/auth";

const FIELD =
  "w-full px-4 py-3 rounded-lg border border-outline bg-slate text-chalk placeholder:text-chalk/40 text-base focus:outline-none focus:ring-1 focus:ring-secondary";

async function post(path: string, body: unknown): Promise<{ error?: string; email?: string }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; email?: string };
    return res.ok ? data : { error: data.error ?? "Something went wrong. Please try again." };
  } catch {
    return { error: "You seem to be offline. Check your connection and try again." };
  }
}

/** Email, then the 6-digit code sent to it. Used on /login and in the chat. */
export function SignInForm({ onSignedIn }: { onSignedIn?: () => void }) {
  const id = useId();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = step === "email" ? await post("/api/auth/start", { email }) : await post("/api/auth/verify", { email, code });
    setBusy(false);
    if (r.error) return setError(r.error);
    if (step === "email") return setStep("code");
    if (r.email) setSignedIn(r.email);
    onSignedIn?.();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {step === "email" ? (
        <div>
          <label htmlFor={`${id}-email`} className="text-sm text-chalk/70 mb-1.5 block">
            Email
          </label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-describedby={error ? `${id}-error` : undefined}
            className={FIELD}
          />
        </div>
      ) : (
        <div>
          <label htmlFor={`${id}-code`} className="text-sm text-chalk/70 mb-1.5 block break-words">
            Enter the 6-digit code sent to {email}
          </label>
          <input
            id={`${id}-code`}
            key="code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
            placeholder="123456"
            aria-describedby={error ? `${id}-error` : undefined}
            className={`${FIELD} mono-num tracking-[0.3em]`}
          />
        </div>
      )}

      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-sell">
          {error}
        </p>
      )}

      <Button type="submit" disabled={busy} className="w-full">
        {step === "email" ? (busy ? "Sending…" : "Email me a code") : busy ? "Checking…" : "Sign in"}
      </Button>

      {step === "code" ? (
        <button
          type="button"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
          className="text-sm text-secondary hover:underline py-1"
        >
          Send a new code or change email
        </button>
      ) : (
        <p className="text-xs text-chalk/60 leading-relaxed">
          No password needed. We save your email to sign you in. See the{" "}
          <Link href="/privacy" className="text-secondary hover:underline">
            privacy page
          </Link>
          .
        </p>
      )}
    </form>
  );
}
