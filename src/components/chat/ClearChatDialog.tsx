"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Clears the chat from the patient's own view. The pharmacy's copy is its
 * record and stays until the pharmacy's retention period ends.
 */
export function ClearChatDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function clear() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setFailed(true);
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("clear_my_chat");
    if (error) {
      setBusy(false);
      setFailed(true);
      return;
    }
    // Reload so the conversation is fetched again without the cleared part.
    window.location.reload();
  }

  return (
    <Sheet open={open} onClose={onClose} title={strings.menu.clearChatTitle}>
      <p className="pb-4 text-sm text-foreground-muted">{strings.menu.clearChatBody}</p>
      {failed && (
        <p role="alert" className="pb-3 text-sm text-danger">
          {strings.menu.clearChatFailed}
        </p>
      )}
      <div className="flex flex-col gap-2 pb-2">
        <button
          type="button"
          data-testid="clear-chat-confirm"
          disabled={busy}
          onClick={() => void clear()}
          className="press w-full rounded-full bg-danger px-4 py-3.5 font-semibold text-background disabled:opacity-60"
        >
          {strings.menu.clearChatConfirm}
        </button>
        <button type="button" onClick={onClose} className="w-full rounded-full border border-line px-4 py-3.5 font-semibold">
          {strings.menu.clearChatCancel}
        </button>
      </div>
    </Sheet>
  );
}
