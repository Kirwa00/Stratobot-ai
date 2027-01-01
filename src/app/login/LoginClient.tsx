"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/Button";
import { Header } from "@/components/Header";
import { SignInForm } from "@/components/SignInForm";
import { signOut, useAuth } from "@/lib/auth";

/** Only paths on this site, so a crafted link can't send someone elsewhere after sign-in. */
function safePath(path: string | null): string {
  return path && /^\/(?![/\\])/.test(path) ? path : "/app";
}

export function LoginClient() {
  const router = useRouter();
  const redirect = safePath(useSearchParams().get("redirect"));
  const auth = useAuth();
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex flex-col flex-1">
      <Header />
      <main className="flex-1 px-4 py-6 flex flex-col justify-center">
        {auth.status === "signed-in" ? (
          <>
            <h1 className="font-display text-2xl text-chalk mb-2">You&apos;re signed in</h1>
            <p className="text-sm text-chalk/70 mb-6 break-words">{auth.email}</p>
            <div className="flex flex-col gap-3">
              <Button onClick={() => router.push(redirect)}>Continue</Button>
              <Button variant="ghost" onClick={async () => setFailed(!(await signOut()))}>
                Sign out
              </Button>
              {failed && (
                <p role="alert" className="text-sm text-sell">
                  Couldn&apos;t sign you out. Check your connection and try again.
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl text-chalk mb-2">Sign in</h1>
            <p className="text-sm text-chalk/70 leading-relaxed mb-6">
              Sign in to chat with the StratoBot assistant. You can build strategies and get your first EA without an account.
            </p>
            <SignInForm onSignedIn={() => router.push(redirect)} />
          </>
        )}
      </main>
    </div>
  );
}
