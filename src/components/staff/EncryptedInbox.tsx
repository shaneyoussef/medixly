"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { encryptionStatusText, useEncryptedThread } from "@/components/chat/useEncryptedThread";
import { strings } from "@/lib/i18n/strings";
import type { ChatConversationSummary } from "@/lib/chat/inbox";

export function EncryptedInbox({
  userId,
  displayName,
  conversations,
  unavailable,
}: {
  userId: string | null;
  displayName: string;
  conversations: readonly ChatConversationSummary[];
  unavailable: boolean;
}) {
  const thread = useEncryptedThread({
    role: "pharmacy",
    userId,
    displayName,
    conversationId: null,
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="display text-title">{strings.encryption.staffTitle}</h1>
        <p className="mt-3 text-sm text-foreground-muted">{strings.encryption.staffBody}</p>
      </div>

      <p
        data-testid="encryption-status"
        className="flex items-start gap-2 px-1 text-sm text-foreground-muted"
      >
        <Icon name="lock" className="mt-0.5 size-3.5 shrink-0 text-accent" />
        {encryptionStatusText(thread.status, "pharmacy")}
      </p>

      {unavailable ? (
        <p className="card px-4 py-8 text-center text-sm text-foreground-muted">
          {strings.encryption.notOnDatabase}
        </p>
      ) : conversations.length === 0 ? (
        <p
          data-testid="encrypted-empty"
          className="card px-4 py-8 text-center text-sm text-foreground-muted"
        >
          {strings.encryption.staffEmpty}
        </p>
      ) : (
        <ul className="rows">
          {conversations.map((conversation) => (
            <li key={conversation.id} className="border-b border-line last:border-b-0">
              <Link
                href={`/staff/messages/${conversation.id}`}
                data-testid={`conversation-${conversation.id}`}
                className="flex items-center justify-between gap-3 px-2 py-4 text-sm hover:bg-surface-muted"
              >
                <span>
                  <span className="block text-base font-bold">{conversation.title}</span>
                  <span className="text-xs text-foreground-muted">{strings.encryption.badge}</span>
                </span>
                <Icon name="chevron" className="size-4 text-foreground-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {userId === null && (
        <p className="text-xs text-foreground-muted">{strings.encryption.staffDemo}</p>
      )}
    </div>
  );
}
