"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";

export function DeleteVisitor({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function remove() {
    if (!window.confirm(`Delete ${email} and all their conversations? This can't be undone.`)) return;
    setState("busy");
    const res = await fetch("/api/admin/conversations", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    }).catch(() => null);
    if (!res?.ok) return setState("failed");
    router.replace("/admin/conversations");
    router.refresh();
  }

  return (
    <div className="border-t border-outline pt-4">
      <Button variant="danger-ghost" size="sm" disabled={state === "busy"} onClick={remove}>
        {state === "busy" ? "Deleting…" : "Delete this visitor's data"}
      </Button>
      <p className="text-xs text-chalk/60 mt-2">Transcripts already emailed to you stay in your inbox. Delete those there.</p>
      {state === "failed" && (
        <p role="alert" className="text-sm text-sell mt-2">
          Couldn&apos;t delete. Try again.
        </p>
      )}
    </div>
  );
}
