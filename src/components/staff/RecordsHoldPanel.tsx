"use client";

import { useActionState } from "react";
import { Icon } from "@/components/ui/Icon";
import { placeHoldAction, releaseHoldAction, type RetentionActionState } from "@/lib/staff/retention";
import type { RecordsHold } from "@/lib/staff/retentionData";

/**
 * Stops the retention clean-up for one patient — for an access request, a
 * complaint, or a College or IPC review (PHIPA s. 13(2)).
 */
export function RecordsHoldPanel({
  patientId,
  requestId,
  hold,
}: {
  patientId: string;
  requestId: string;
  hold: RecordsHold | null;
}) {
  const [placed, placeAction, placing] = useActionState<RetentionActionState | undefined, FormData>(
    placeHoldAction,
    undefined,
  );
  const [released, releaseAction, releasing] = useActionState<RetentionActionState | undefined, FormData>(
    releaseHoldAction,
    undefined,
  );
  const state = hold ? released : placed;

  return (
    <section className="card rounded-[22px] px-4 py-4" data-testid="records-hold">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon name="lock" className="size-3.5" />
        Records hold
      </h2>

      {hold ? (
        <form action={releaseAction} className="mt-2 flex flex-col gap-2">
          <p className="text-sm">
            <span className="font-semibold">On hold:</span> {hold.reason}
          </p>
          <p className="text-xs text-foreground-muted">
            Nothing of this patient&apos;s is deleted while the hold is on.
          </p>
          <input type="hidden" name="holdId" value={hold.id} />
          <input type="hidden" name="requestId" value={requestId} />
          <button
            type="submit"
            disabled={releasing}
            className="press w-fit rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold hover:bg-foreground/5"
          >
            Release hold
          </button>
        </form>
      ) : (
        <form action={placeAction} className="mt-2 flex flex-col gap-2">
          <p className="text-xs text-foreground-muted">
            Use this for an access request, a complaint, or a College or IPC review. The nightly
            clean-up skips this patient until you release it.
          </p>
          <input type="hidden" name="patientId" value={patientId} />
          <input type="hidden" name="requestId" value={requestId} />
          <input
            name="reason"
            required
            minLength={3}
            maxLength={500}
            placeholder="Reason, e.g. Access request received"
            className="rounded-xl border border-line bg-background px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={placing}
            className="press w-fit rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold hover:bg-foreground/5"
          >
            Place hold
          </button>
        </form>
      )}

      {state?.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.notice && <p role="status" className="mt-2 text-sm text-foreground-soft">{state.notice}</p>}
    </section>
  );
}
