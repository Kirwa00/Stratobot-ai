"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export function Header({
  title,
  back,
  onSettings,
  showUserMenu = false,
}: {
  title?: string;
  back?: boolean;
  onSettings?: () => void;
  showUserMenu?: boolean;
}) {
  const router = useRouter();
  const auth = useAuth();

  return (
    <header className="flex items-center justify-between h-14 px-4 border-b border-outline shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        {back ? (
          <button
            aria-label="Back"
            onClick={() => router.back()}
            className="material-symbols-outlined -ml-1 p-1 rounded-md hover:bg-slate-high"
          >
            arrow_back
          </button>
        ) : (
          <Link href="/app" className="font-display font-bold tracking-tight text-lg text-chalk">
            StratoBot
          </Link>
        )}
        {title && back && (
          // Nav-bar label, not the page's heading — each page renders its
          // own <h1> for its actual content further down.
          <p className="font-medium text-[15px] truncate text-chalk">{title}</p>
        )}
      </div>
      
      <div className="flex items-center gap-2">
        {showUserMenu && auth.status === "signed-in" && (
          <div
            title={auth.email}
            className="w-8 h-8 rounded-full bg-signal flex items-center justify-center text-on-signal text-xs font-medium"
          >
            {auth.email.charAt(0).toUpperCase()}
          </div>
        )}

        {!back && (
          <Link
            href="/feedback"
            aria-label="Send feedback"
            title="Send feedback"
            className="material-symbols-outlined p-1 rounded-md hover:bg-slate-high text-chalk/70"
          >
            chat_bubble
          </Link>
        )}

        {/* Account entry point, on top-level pages only. /login shows the account once signed in. */}
        {!back && (
          <Link
            href="/login"
            aria-label={auth.status === "signed-in" ? "Your account" : "Sign in"}
            title={auth.status === "signed-in" ? auth.email : "Sign in"}
            className="material-symbols-outlined p-1 rounded-md hover:bg-slate-high text-chalk/70"
          >
            {auth.status === "signed-in" ? "account_circle" : "person"}
          </Link>
        )}

        {onSettings ? (
          <button
            aria-label="Settings"
            onClick={onSettings}
            className="material-symbols-outlined p-1 rounded-md hover:bg-slate-high"
          >
            settings
          </button>
        ) : (
          !showUserMenu && <span className="w-7" />
        )}
      </div>
    </header>
  );
}
