"use client";

import { useSyncExternalStore } from "react";

// Who is signed in, shared by the header, /login and the chat widget. The
// session itself is an httpOnly cookie the browser can't read, so this asks
// the server once per page load (see lib/server/user-auth.ts).

export type AuthState = { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; email: string };

const LOADING: AuthState = { status: "loading" };
let state: AuthState = LOADING;
let chatOn = false;
let asked = false;
const listeners = new Set<() => void>();

function set(next: AuthState) {
  state = next;
  listeners.forEach((l) => l());
}

export function setSignedIn(email: string) {
  set({ status: "signed-in", email });
}

export function setSignedOut() {
  set({ status: "signed-out" });
}

async function load() {
  try {
    // Left over from the old browser-only login.
    window.localStorage.removeItem("stratobot_auth_v1");
  } catch {
    // storage blocked
  }
  try {
    const { email, chat } = (await (await fetch("/api/auth/me")).json()) as { email: string | null; chat: boolean };
    chatOn = chat;
    // A sign-in that finished while this was in flight wins.
    set(state !== LOADING ? state : email ? { status: "signed-in", email } : { status: "signed-out" });
  } catch {
    if (state === LOADING) setSignedOut();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    void load();
  }
  return () => {
    listeners.delete(listener);
  };
}

export function useAuth(): AuthState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => LOADING
  );
}

/** False until the server says the chat is configured, so visitors never see a button that can't work. */
export function useChatAvailable(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => chatOn,
    () => false
  );
}

export async function signOut(): Promise<boolean> {
  const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
  if (!res?.ok) return false;
  setSignedOut();
  return true;
}
