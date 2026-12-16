"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { sendSealedNote } from "@/lib/chat/sendSealedNote";
import { Icon } from "@/components/ui/Icon";
import { transitionRequestAction, type StaffActionState } from "@/lib/staff/actions";
import { transitionsFor, type RequestStatus } from "@/lib/requests/status";

/**
 * The buttons are generated from the same lifecycle table the server enforces,
 * so a pharmacist is never offered a change that will be refused.
 *
 * A note is sealed on this device and delivered to the patient's chat as an
 * encrypted message before the status changes; only its message id reaches
 * the server.
 */
export function TransitionForm({
  requestId,
  status,
  staffUserId,
  displayName,
  patientId,
  context,
}: {
  requestId: string;
  status: RequestStatus;
  /** Null in the demo, where nothing is sent. */
  staffUserId: string | null;
  displayName: string;
  patientId: string;
  /** "Refill prescription request MX-ABCDE", so the patient knows what the note is about. */
  context: string;
}) {
  const [state, formAction] = useActionState<StaffActionState | undefined, FormData>(
    transitionRequestAction,
    undefined,
  );
  const [sending, setSending] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (submitter?.name) data.set(submitter.name, submitter.value);
    const note = data.get("note")?.toString().trim() ?? "";
    data.delete("note");
    data.set("hasNote", note ? "1" : "");
    setNoteError(null);

    if (note && staffUserId) {
      setSending(true);
      const sent = await sendSealedNote({ staffUserId, displayName, patientId, text: `About your ${context}:\n\n${note}` });
      setSending(false);
      if (!sent.ok) {
        setNoteError(sent.error);
        return;
      }
      data.set("noteMessageId", sent.messageId);
      form.reset();
    }
    startTransition(() => formAction(data));
  }

  const options = transitionsFor(status, "staff");
  const needsNote = options.some((option) => option.requiresNote);

  if (options.length === 0) {
    return (
      <p className="text-sm text-foreground-muted">
        This request is finished. Its history cannot be rewritten — anything further is a new
        request.
      </p>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <input type="hidden" name="requestId" value={requestId} />

      {(noteError ?? state?.error) && (
        <p
          role="alert"
          data-testid="transition-error"
          className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {noteError ?? state?.error}
        </p>
      )}
      {state?.notice && (
        <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent">
          {state.notice}
        </p>
      )}

      {needsNote && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Note for the patient</span>
          <textarea
            name="note"
            rows={2}
            maxLength={2000}
            data-testid="transition-note"
            placeholder="Needed when you ask for more, or say it cannot be done."
            className="w-full resize-y card rounded-[22px] px-3 py-2 text-sm outline-none focus:border-brand"
          />
          <span className="mt-1 block text-xs text-foreground-muted">
            Sent to the patient&rsquo;s chat word for word, end-to-end encrypted.
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {options.map((option, index) => (
          <button
            key={option.to}
            type="submit"
            name="toStatus"
            value={option.to}
            disabled={sending}
            data-testid={`transition-${option.to}`}
            className={`rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
              index === 0
                ? "bg-brand text-brand-contrast hover:bg-brand-strong"
                : "border border-line bg-surface hover:bg-surface-muted"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </form>
  );
}
