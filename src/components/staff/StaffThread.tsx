"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { encryptionStatusText, useEncryptedThread } from "@/components/chat/useEncryptedThread";
import { strings } from "@/lib/i18n/strings";

export function StaffThread({
  conversationId,
  userId,
  displayName,
}: {
  conversationId: string;
  userId: string | null;
  displayName: string;
}) {
  const thread = useEncryptedThread({
    role: "pharmacy",
    userId,
    displayName,
    peerName: "Patient",
    conversationId,
  });
  const [draft, setDraft] = useState("");
  const canSend = draft.trim().length > 0;

  return (
    <div className="flex min-h-[70dvh] flex-col gap-4">
      <div>
        <Link href="/staff/messages" className="text-sm font-medium text-brand-ink">
          {strings.encryption.back}
        </Link>
        <h1 className="mt-2 display text-[32px] leading-[34px]">{strings.encryption.staffTitle}</h1>
        <p className="mt-1 text-sm text-foreground-muted">{strings.encryption.staffBody}</p>
      </div>

      <p
        data-testid="encryption-status"
        className="flex items-start gap-2 card rounded-[22px] px-3 py-2 text-xs text-foreground-muted"
      >
        <Icon name="lock" className="mt-0.5 size-3.5 shrink-0 text-accent" />
        {encryptionStatusText(thread.status, "pharmacy")}
      </p>

      <div
        className="flex flex-1 flex-col gap-3 card rounded-[22px] px-3 py-4"
        role="log"
        aria-label={strings.timeline.label}
      >
        {thread.messages.length === 0 && (
          <p className="text-center text-sm text-foreground-muted" data-testid="staff-thread-empty">
            {strings.encryption.staffWaiting}
          </p>
        )}
        {thread.messages.map((message) => {
          const mine = message.direction === "outgoing";
          return (
            <div key={message.id} className={mine ? "flex flex-col items-end" : "flex flex-col items-start"}>
              <div
                className={
                  mine
                    ? "user-bubble max-w-[85%] rounded-[18px] px-3.5 py-2.5"
                    : "max-w-[85%] px-1 py-0.5"
                }
              >
                {!mine && (
                  <p className="text-xs font-medium text-foreground-muted">{message.authorName}</p>
                )}
                <p
                  data-testid="secure-message"
                  className={`whitespace-pre-wrap break-words text-sm ${message.unreadable ? "italic" : ""}`}
                >
                  {message.text}
                </p>
              </div>
              {message.delivery === "failed" && (
                <span className="mt-0.5 text-[11px] text-danger">
                  {message.failureHint ?? strings.states.sendFailed}{" "}
                  <button type="button" className="font-semibold underline" onClick={() => void thread.retry(message.id)}>
                    {strings.states.retry}
                  </button>
                </span>
              )}
              {message.delivery === "sent" && !message.unreadable && (
                <span className="mt-0.5 flex items-center gap-1 text-[11px] text-foreground-muted">
                  <Icon name="lock" className="size-3" />
                  {strings.encryption.badge}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSend) return;
          const text = draft;
          setDraft("");
          const id = crypto.randomUUID();
          void thread.send(text, id);
        }}
      >
        <textarea
          rows={2}
          value={draft}
          data-testid="staff-composer"
          onChange={(event) => setDraft(event.target.value)}
          placeholder={strings.encryption.replyPlaceholder}
          aria-label={strings.encryption.replyPlaceholder}
          className="min-h-11 flex-1 resize-none card rounded-[22px] px-4 py-2.5 text-base leading-6 outline-none placeholder:text-foreground-muted focus:border-brand"
        />
        <button
          type="submit"
          data-testid="staff-send"
          disabled={!canSend}
          className="inline-flex h-11 items-center justify-center rounded-full bg-brand px-4 text-sm font-medium text-brand-contrast disabled:bg-surface-muted disabled:text-foreground-muted"
        >
          {strings.composer.send}
        </button>
      </form>
    </div>
  );
}
