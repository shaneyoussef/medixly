"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { envelopeRecipient, openMessage } from "@/lib/crypto/e2e";
import { readDeviceKey } from "@/lib/crypto/keyStore";
import { parseRequestDetails, type RequestDetails } from "@/lib/requests/details";
import { requestSealContext } from "@/lib/requests/submit";
import type { SealedRequestDetails } from "@/lib/staff/queue";

type OpenState =
  | { state: "opening" }
  | { state: "open"; details: RequestDetails }
  | { state: "other-device" }
  | { state: "unreadable" };

/**
 * What the patient asked for. The details were sealed in the patient's
 * browser to this pharmacy's device key, so they are opened here, on this
 * device, and never pass through the server in the clear.
 */
export function SealedDetails({
  staffUserId,
  patientId,
  sealed,
}: {
  staffUserId: string | null;
  patientId: string;
  sealed: SealedRequestDetails | null;
}) {
  const [opened, setOpened] = useState<OpenState>({ state: "opening" });

  useEffect(() => {
    if (!sealed || !staffUserId) return;
    let cancelled = false;
    void (async () => {
      try {
        // Read only: the dashboard's key guard is what creates or restores keys.
        const key = await readDeviceKey(staffUserId);
        if (!key || envelopeRecipient(sealed.envelope) !== key.publicKeySpki) {
          if (!cancelled) setOpened({ state: "other-device" });
          return;
        }
        const plaintext = await openMessage({
          envelope: sealed.envelope,
          privateKey: key.privateKey,
          peerPublicKeySpki: sealed.senderPublicKey,
          senderPublicKeySpki: sealed.senderPublicKey,
          ...requestSealContext(sealed.idempotencyKey, patientId),
        });
        const details = parseRequestDetails(plaintext);
        if (!cancelled) setOpened(details ? { state: "open", details } : { state: "unreadable" });
      } catch {
        if (!cancelled) setOpened({ state: "unreadable" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [patientId, sealed, staffUserId]);

  if (!sealed) return null;

  return (
    <section className="card rounded-[22px] px-4 py-4" data-testid="sealed-details" aria-live="polite">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon name="lock" className="size-3.5 text-brand-ink" />
        Request details
      </h2>

      {opened.state === "opening" && <p className="mt-2 text-sm text-foreground-muted">Opening on this device…</p>}

      {opened.state === "other-device" && (
        <p className="mt-2 text-sm text-foreground-soft">
          These details were sealed to the pharmacy&apos;s other device. Reload the dashboard and enter your recovery
          code to open them here, or open this request on that device.
        </p>
      )}

      {opened.state === "unreadable" && (
        <p className="mt-2 text-sm text-foreground-soft">
          These details could not be opened on this device. Ask the patient to send them again.
        </p>
      )}

      {opened.state === "open" && (
        <div className="mt-3 flex flex-col gap-4">
          {opened.details.sections.map((section) => (
            <div key={section.title}>
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-foreground-muted">
                {section.title}
              </h3>
              <dl className="mt-1.5 divide-y divide-hairline">
                {section.rows.map((row, index) =>
                  // A whole question reads better above its answer than in a narrow column.
                  row.label.length > 40 ? (
                    <div key={`${row.label}-${index}`} className="flex flex-col gap-0.5 py-1.5 text-sm">
                      <dt className="text-foreground-muted">{row.label}</dt>
                      <dd className="whitespace-pre-wrap break-words font-semibold">{row.value}</dd>
                    </div>
                  ) : (
                    <div key={`${row.label}-${index}`} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5 text-sm">
                      <dt className="text-foreground-muted">{row.label}</dt>
                      <dd className="whitespace-pre-wrap break-words">{row.value}</dd>
                    </div>
                  ),
                )}
              </dl>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
