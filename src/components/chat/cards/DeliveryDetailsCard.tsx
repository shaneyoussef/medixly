"use client";

import { useState } from "react";
import { strings } from "@/lib/i18n/strings";
import type { RefillDelivery } from "@/lib/chat/refill";
import type { ServiceId } from "@/lib/services/registry";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { fieldClass, primaryClass, secondaryClass } from "./ui";

export function DeliveryDetailsCard({
  serviceId,
  delivery,
  confirmed,
  onUpdate,
  onConfirm,
  onEdit,
  testIds,
}: {
  serviceId: ServiceId;
  delivery: RefillDelivery;
  confirmed: boolean;
  onUpdate: (delivery: RefillDelivery) => void;
  onConfirm: () => void;
  onEdit: () => void;
  testIds: {
    card: string;
    phone: string;
    address: string;
    notes: string;
    confirm: string;
    edit: string;
    confirmed: string;
  };
}) {
  const ready = delivery.phone.trim().length > 0 && delivery.address.trim().length > 0;
  const [editing, setEditing] = useState(() => !ready);
  const showForm = !confirmed && (editing || !ready);

  return (
    <ServiceCardFrame
      serviceId={serviceId}
      phase={confirmed ? "status" : showForm ? "input" : "review"}
      progress={confirmed ? "submitted" : "open"}
      testId={testIds.card}
      active={!confirmed}
      showDraftWarning
    >
      <div>
        <h4 className="display text-heading">{strings.refill.deliveryTitle}</h4>
        <p className="mt-1 text-foreground-muted">
          {showForm && !ready ? strings.refill.deliveryPrompt : strings.refill.deliveryBody}
        </p>
      </div>
      {showForm ? (
        <div className="mt-3 flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.refill.phone}</span>
            <input
              data-testid={testIds.phone}
              value={delivery.phone}
              onChange={(event) => onUpdate({ ...delivery, phone: event.target.value })}
              autoComplete="tel"
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.refill.address}</span>
            <textarea
              data-testid={testIds.address}
              value={delivery.address}
              onChange={(event) => onUpdate({ ...delivery, address: event.target.value })}
              rows={3}
              autoComplete="street-address"
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.refill.notes}</span>
            <textarea
              data-testid={testIds.notes}
              value={delivery.notes}
              onChange={(event) => onUpdate({ ...delivery, notes: event.target.value })}
              rows={2}
              placeholder={strings.refill.notesHint}
              className={fieldClass}
            />
          </label>
          {!ready && <p className="text-xs text-foreground-muted">{strings.refill.missingDelivery}</p>}
        </div>
      ) : (
        <dl className="mt-3 flex flex-col gap-2">
          <Detail term={strings.refill.phone} value={delivery.phone} />
          <Detail term={strings.refill.address} value={delivery.address} />
          {delivery.notes.length > 0 && <Detail term={strings.refill.notes} value={delivery.notes} />}
          {confirmed && (
            <p className="text-sm font-medium text-accent" data-testid={testIds.confirmed}>
              {strings.refill.confirmed}
            </p>
          )}
        </dl>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {showForm ? (
          <button
            type="button"
            data-testid={testIds.confirm}
            className={primaryClass}
            onClick={onConfirm}
            disabled={!ready}
          >
            {strings.card.submit}
          </button>
        ) : confirmed ? (
          <button
            type="button"
            data-testid={testIds.edit}
            className={secondaryClass}
            onClick={() => {
              setEditing(true);
              onEdit();
            }}
          >
            {strings.refill.edit}
          </button>
        ) : (
          <>
            <button type="button" data-testid={testIds.confirm} className={primaryClass} onClick={onConfirm}>
              {strings.card.submit}
            </button>
            <button type="button" data-testid={testIds.edit} className={secondaryClass} onClick={() => setEditing(true)}>
              {strings.refill.edit}
            </button>
          </>
        )}
      </div>
    </ServiceCardFrame>
  );
}

function Detail({ term, value }: { term: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface px-3 py-2">
      <dt className="text-xs font-medium text-foreground-muted">{term}</dt>
      <dd className="whitespace-pre-wrap">{value}</dd>
    </div>
  );
}
