"use client";

import { useActionState } from "react";
import { saveRetentionPolicyAction, type RetentionActionState } from "@/lib/staff/retention";
import type { RetentionPolicy } from "@/lib/staff/retentionData";

const field = "w-28 rounded-xl border border-line bg-background px-3 py-2 text-sm tabular-nums";

/** The pharmacy's written retention periods, applied by the nightly clean-up. */
export function RetentionSettings({ policy, canEdit }: { policy: RetentionPolicy; canEdit: boolean }) {
  const [state, formAction, pending] = useActionState<RetentionActionState | undefined, FormData>(
    saveRetentionPolicyAction,
    undefined,
  );

  return (
    <form action={formAction} className="mt-3 flex flex-col gap-3" data-testid="retention-settings">
      {[
        { name: "chatDays", label: "Chat messages", hint: "Days after a message is sent", value: policy.chatDays, min: 30, max: 3650 },
        {
          name: "closedRequestDays",
          label: "Closed requests",
          hint: "Days after a request is completed, refused or cancelled",
          value: policy.closedRequestDays,
          min: 30,
          max: 3650,
        },
        {
          name: "emptyGuestDays",
          label: "Guest accounts that never sent anything",
          hint: "Days after the guest started",
          value: policy.emptyGuestDays,
          min: 7,
          max: 365,
        },
      ].map((item) => (
        <label key={item.name} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            <span className="font-medium">{item.label}</span>
            <span className="block text-xs text-foreground-muted">{item.hint}</span>
          </span>
          <input
            type="number"
            name={item.name}
            defaultValue={item.value}
            min={item.min}
            max={item.max}
            step={1}
            required
            disabled={!canEdit}
            className={field}
          />
        </label>
      ))}

      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {state?.notice && <p role="status" className="text-sm text-foreground-soft">{state.notice}</p>}

      {canEdit ? (
        <button
          type="submit"
          disabled={pending}
          className="press w-fit rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-contrast disabled:opacity-60"
        >
          Save retention periods
        </button>
      ) : (
        <p className="text-xs text-foreground-muted">Only a pharmacist can change these.</p>
      )}
    </form>
  );
}
