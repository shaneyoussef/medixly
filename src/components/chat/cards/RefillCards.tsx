"use client";

import { useState, type ReactNode } from "react";
import { strings } from "@/lib/i18n/strings";
import type { ServiceCardEntry } from "@/lib/chat/state";
import type { RefillKind, RefillState } from "@/lib/chat/refill";
import { DeliveryDetailsCard } from "./DeliveryDetailsCard";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { ChoiceButton, Chip, fieldClass, primaryClass, secondaryClass, Segment, SegmentedControl, StepTitle } from "./ui";

export function RefillCards({
  entry,
  onAdd,
  onRemove,
  onSendPrescriptions,
  onEditPrescriptions,
  onChooseFulfillment,
  onAdvance,
  onUpdateDelivery,
  onConfirmDelivery,
  onEditDelivery,
  onDiscard,
}: {
  entry: ServiceCardEntry;
  onAdd: (kind: RefillKind, value: string) => void;
  onRemove: (prescriptionId: string) => void;
  onSendPrescriptions: () => void;
  onEditPrescriptions: () => void;
  onChooseFulfillment: (fulfillment: "pickup" | "delivery") => void;
  onAdvance: () => void;
  onUpdateDelivery: (delivery: { phone: string; address: string; notes: string }) => void;
  onConfirmDelivery: () => void;
  onEditDelivery: () => void;
  onDiscard: () => void;
}) {
  const refill = entry.refill;
  if (!refill) return null;

  const medicationsLocked = refill.step !== "medications";
  const submitted = refill.step === "confirmed";
  const pickupShown = refill.fulfillment === "pickup" && submitted;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <ServiceCardFrame
          serviceId="REFILL"
          phase={medicationsLocked ? "review" : "input"}
          progress={submitted ? "submitted" : medicationsLocked ? "completed" : "open"}
          active={refill.step === "medications"}
          showDraftWarning={!medicationsLocked}
          onDiscard={entry.status === "open" ? onDiscard : undefined}
        >
          <StepTitle title={strings.refill.medicationsTitle} body={strings.refill.medicationsBody} />
          {entry.openingNote.length > 0 && (
            <p className="mt-4 rounded-2xl bg-background px-4 py-3">
              <span className="block text-xs font-medium text-foreground-muted">{strings.refill.yourNote}</span>
              {entry.openingNote}
            </p>
          )}
          {medicationsLocked ? (
            <>
              <div className="mt-4">
                <PrescriptionList refill={refill} locked onRemove={onRemove} />
              </div>
              <div className="mt-4">
                <button type="button" className={secondaryClass} onClick={onEditPrescriptions}>
                  {strings.refill.changePrescriptions}
                </button>
              </div>
            </>
          ) : (
            <MedicationForm
              canSend={refill.prescriptions.length > 0}
              onAdd={onAdd}
              onSend={onSendPrescriptions}
            >
              <PrescriptionList refill={refill} locked={false} onRemove={onRemove} />
            </MedicationForm>
          )}
        </ServiceCardFrame>
      </div>

      {refill.step !== "medications" && (
        <div>
          <ServiceCardFrame
            serviceId="REFILL"
            phase={refill.step === "fulfillment" ? "input" : "review"}
            progress={submitted ? "submitted" : refill.step === "fulfillment" ? "open" : "completed"}
            testId="refill-fulfillment"
            active={refill.step === "fulfillment"}
            showDraftWarning={refill.step === "fulfillment" || refill.fulfillment === "pickup"}
          >
            <StepTitle title={strings.refill.fulfillmentTitle} body={strings.refill.fulfillmentBody} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <ChoiceButton
                testId="refill-pickup"
                pressed={refill.fulfillment === "pickup"}
                disabled={refill.deliveryConfirmed}
                onClick={() => onChooseFulfillment("pickup")}
              >
                {strings.refill.pickup}
              </ChoiceButton>
              <ChoiceButton
                testId="refill-delivery"
                pressed={refill.fulfillment === "delivery"}
                disabled={refill.deliveryConfirmed}
                onClick={() => onChooseFulfillment("delivery")}
              >
                {strings.refill.delivery}
              </ChoiceButton>
            </div>
            {refill.step === "fulfillment" && (
              <button
                type="button"
                data-testid="refill-advance"
                className={`${primaryClass} mt-4 w-full`}
                disabled={refill.fulfillment === null}
                onClick={onAdvance}
              >
                {refill.fulfillment === "pickup" ? strings.card.submit : strings.card.next}
              </button>
            )}
          </ServiceCardFrame>
        </div>
      )}

      {refill.fulfillment === "pickup" && refill.step === "confirmed" && (
        <div
          data-testid="refill-pickup-message"
          data-fill-card={pickupShown ? "true" : undefined}
          className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5"
        >
          <p className="text-xs font-medium text-foreground-muted">Pharmacy</p>
          <p className="mt-0.5 text-sm">{strings.refill.pickupMessage}</p>
        </div>
      )}

      {(refill.step === "delivery" || (refill.step === "confirmed" && refill.fulfillment === "delivery")) && (
        <div>
          <DeliveryDetailsCard
            serviceId="REFILL"
            delivery={refill.delivery}
            confirmed={refill.deliveryConfirmed}
            onUpdate={onUpdateDelivery}
            onConfirm={onConfirmDelivery}
            onEdit={onEditDelivery}
            testIds={{
              card: "refill-delivery-card",
              phone: "refill-phone",
              address: "refill-address",
              notes: "refill-notes",
              confirm: "refill-confirm",
              edit: "refill-edit",
              confirmed: "refill-confirmed",
            }}
          />
        </div>
      )}
    </div>
  );
}

function PrescriptionList({
  refill,
  locked,
  onRemove,
}: {
  refill: RefillState;
  locked: boolean;
  onRemove: (id: string) => void;
}) {
  if (refill.prescriptions.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" data-testid="refill-prescriptions">
      {refill.prescriptions.map((item) => (
        <li key={item.id} className="max-w-full">
          <Chip
            removeLabel={`${strings.refill.remove}: ${item.value}`}
            onRemove={locked ? undefined : () => onRemove(item.id)}
          >
            <span className="sr-only">
              {item.kind === "name" ? strings.refill.kindName : strings.refill.kindNumber}:{" "}
            </span>
            {item.value}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

function MedicationForm({
  canSend,
  onAdd,
  onSend,
  children,
}: {
  canSend: boolean;
  onAdd: (kind: RefillKind, value: string) => void;
  onSend: () => void;
  /** The prescriptions added so far, shown under the input. */
  children: ReactNode;
}) {
  const [kind, setKind] = useState<RefillKind>("name");
  const [value, setValue] = useState("");

  function add() {
    const trimmed = value.trim();
    if (!trimmed) return;
    onAdd(kind, trimmed);
    setValue("");
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <SegmentedControl label={strings.refill.medicationsTitle}>
        <Segment testId="refill-kind-name" pressed={kind === "name"} onClick={() => setKind("name")}>
          {strings.refill.kindName}
        </Segment>
        <Segment testId="refill-kind-number" pressed={kind === "number"} onClick={() => setKind("number")}>
          {strings.refill.kindNumber}
        </Segment>
      </SegmentedControl>
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{kind === "name" ? strings.refill.kindName : strings.refill.kindNumber}</span>
          <input
          data-testid="refill-value"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
            placeholder={kind === "name" ? strings.refill.namePlaceholder : strings.refill.kindNumber}
            className={fieldClass}
          />
        </label>
        <button type="button" data-testid="refill-add" className={secondaryClass} onClick={add} disabled={value.trim().length === 0}>
          {strings.refill.add}
        </button>
      </div>
      {children}
      <button type="button" data-testid="refill-send" className={`${primaryClass} w-full`} onClick={onSend} disabled={!canSend}>
        {strings.card.next}
      </button>
      {!canSend && <p className="text-sm text-foreground-muted">{strings.refill.needOne}</p>}
    </div>
  );
}

