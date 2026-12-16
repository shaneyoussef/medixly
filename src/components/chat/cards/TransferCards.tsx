"use client";

import { useState } from "react";
import { strings } from "@/lib/i18n/strings";
import type { ServiceCardEntry } from "@/lib/chat/state";
import type { TransferPharmacyMode, TransferSource } from "@/lib/chat/transfer";
import { DeliveryDetailsCard } from "./DeliveryDetailsCard";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { ChoiceButton, Chip, fieldClass, primaryClass, secondaryClass, StepTitle } from "./ui";

export function TransferCards({
  entry,
  onChooseSource,
  onAddItem,
  onRemoveItem,
  onSendSource,
  onEditSource,
  onChoosePharmacyMode,
  onUpdatePharmacy,
  onSendPharmacy,
  onEditPharmacy,
  onChooseFulfillment,
  onAdvance,
  onUpdateDelivery,
  onConfirmDelivery,
  onEditDelivery,
  onDiscard,
}: {
  entry: ServiceCardEntry;
  onChooseSource: (source: TransferSource) => void;
  onAddItem: (value: string) => void;
  onRemoveItem: (itemId: string) => void;
  onSendSource: () => void;
  onEditSource: () => void;
  onChoosePharmacyMode: (mode: TransferPharmacyMode) => void;
  onUpdatePharmacy: (pharmacy: { name: string; phone: string; address: string }) => void;
  onSendPharmacy: () => void;
  onEditPharmacy: () => void;
  onChooseFulfillment: (fulfillment: "pickup" | "delivery") => void;
  onAdvance: () => void;
  onUpdateDelivery: (delivery: { phone: string; address: string; notes: string }) => void;
  onConfirmDelivery: () => void;
  onEditDelivery: () => void;
  onDiscard: () => void;
}) {
  const transfer = entry.transfer;
  if (!transfer) return null;

  const sourceLocked = transfer.step !== "source";
  const pharmacyLocked = transfer.step !== "source" && transfer.step !== "pharmacy";
  const submitted = transfer.step === "confirmed";

  return (
    <div className="flex flex-col gap-3">
      <div>
        <ServiceCardFrame
          serviceId="TRANSFER"
          phase={sourceLocked ? "review" : "input"}
          progress={submitted ? "submitted" : sourceLocked ? "completed" : "open"}
          testId="transfer-source"
          active={transfer.step === "source"}
          showDraftWarning={!sourceLocked}
          onDiscard={entry.status === "open" ? onDiscard : undefined}
        >
          <StepTitle title={strings.transfer.sourceTitle} body={strings.transfer.sourceBody} />
          <div className="mt-3 flex flex-col gap-2" role="group" aria-label={strings.transfer.sourceTitle}>
            <ChoiceButton
              testId="transfer-source-profile"
              pressed={transfer.source === "profile"}
              disabled={sourceLocked}
              onClick={() => onChooseSource("profile")}
            >
              {strings.transfer.fullProfile}
            </ChoiceButton>
            <ChoiceButton
              testId="transfer-source-number"
              pressed={transfer.source === "number"}
              disabled={sourceLocked}
              onClick={() => onChooseSource("number")}
            >
              {strings.transfer.kindNumber}
            </ChoiceButton>
            <ChoiceButton
              testId="transfer-source-name"
              pressed={transfer.source === "name"}
              disabled={sourceLocked}
              onClick={() => onChooseSource("name")}
            >
              {strings.transfer.kindName}
            </ChoiceButton>
          </div>
          {transfer.source === "profile" && (
            <p className="mt-3 text-sm">{strings.transfer.fullProfileBody}</p>
          )}
          <ItemList transferItems={transfer.items} locked={sourceLocked} onRemove={onRemoveItem} />
          {sourceLocked ? (
            <div className="mt-3">
              <button type="button" className={secondaryClass} onClick={onEditSource}>
                {strings.transfer.change}
              </button>
            </div>
          ) : (
            <SourceEntry
              key={transfer.source ?? "none"}
              source={transfer.source}
              itemCount={transfer.items.length}
              onAdd={onAddItem}
              onSend={onSendSource}
            />
          )}
        </ServiceCardFrame>
      </div>

      {transfer.step !== "source" && (
        <div>
          <ServiceCardFrame
            serviceId="TRANSFER"
            phase={pharmacyLocked ? "review" : "input"}
            progress={submitted ? "submitted" : pharmacyLocked ? "completed" : "open"}
            testId="transfer-pharmacy"
            active={transfer.step === "pharmacy"}
            showDraftWarning={transfer.step === "pharmacy"}
          >
            <StepTitle title={strings.transfer.pharmacyTitle} body={strings.transfer.pharmacyBody} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <ChoiceButton
                testId="transfer-pharmacy-search"
                pressed={transfer.pharmacyMode === "search"}
                disabled={pharmacyLocked}
                onClick={() => onChoosePharmacyMode("search")}
              >
                {strings.transfer.searchName}
              </ChoiceButton>
              <ChoiceButton
                testId="transfer-pharmacy-details"
                pressed={transfer.pharmacyMode === "details"}
                disabled={pharmacyLocked}
                onClick={() => onChoosePharmacyMode("details")}
              >
                {strings.transfer.enterDetails}
              </ChoiceButton>
            </div>
            {pharmacyLocked ? (
              <PharmacySummary transfer={transfer} onEdit={onEditPharmacy} />
            ) : (
              <PharmacyForm transfer={transfer} onUpdate={onUpdatePharmacy} onSend={onSendPharmacy} />
            )}
          </ServiceCardFrame>
        </div>
      )}

      {transfer.step !== "source" && transfer.step !== "pharmacy" && (
        <div>
          <ServiceCardFrame
            serviceId="TRANSFER"
            phase={transfer.step === "fulfillment" ? "input" : "review"}
            progress={submitted ? "submitted" : transfer.step === "fulfillment" ? "open" : "completed"}
            testId="transfer-fulfillment"
            active={transfer.step === "fulfillment"}
            showDraftWarning={transfer.step === "fulfillment" || transfer.fulfillment === "pickup"}
          >
            <StepTitle title={strings.transfer.fulfillmentTitle} body={strings.transfer.fulfillmentBody} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <ChoiceButton
                testId="transfer-pickup"
                pressed={transfer.fulfillment === "pickup"}
                disabled={transfer.deliveryConfirmed}
                onClick={() => onChooseFulfillment("pickup")}
              >
                {strings.transfer.pickup}
              </ChoiceButton>
              <ChoiceButton
                testId="transfer-delivery"
                pressed={transfer.fulfillment === "delivery"}
                disabled={transfer.deliveryConfirmed}
                onClick={() => onChooseFulfillment("delivery")}
              >
                {strings.transfer.delivery}
              </ChoiceButton>
            </div>
            {transfer.step === "fulfillment" && (
              <button
                type="button"
                data-testid="transfer-advance"
                className={`${primaryClass} mt-3`}
                disabled={transfer.fulfillment === null}
                onClick={onAdvance}
              >
                {transfer.fulfillment === "pickup" ? strings.card.submit : strings.card.next}
              </button>
            )}
          </ServiceCardFrame>
        </div>
      )}

      {transfer.fulfillment === "pickup" && transfer.step === "confirmed" && (
        <div
          data-testid="transfer-pickup-message"
          data-fill-card="true"
          className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5"
        >
          <p className="text-xs font-medium text-foreground-muted">Pharmacy</p>
          <p className="mt-0.5 text-sm">{strings.transfer.pickupMessage}</p>
        </div>
      )}

      {(transfer.step === "delivery" || (transfer.step === "confirmed" && transfer.fulfillment === "delivery")) && (
        <div>
          <DeliveryDetailsCard
            serviceId="TRANSFER"
            delivery={transfer.delivery}
            confirmed={transfer.deliveryConfirmed}
            onUpdate={onUpdateDelivery}
            onConfirm={onConfirmDelivery}
            onEdit={onEditDelivery}
            testIds={{
              card: "transfer-delivery-card",
              phone: "transfer-phone",
              address: "transfer-address",
              notes: "transfer-notes",
              confirm: "transfer-confirm",
              edit: "transfer-delivery-edit",
              confirmed: "transfer-confirmed",
            }}
          />
        </div>
      )}
    </div>
  );
}

function ItemList({
  transferItems,
  locked,
  onRemove,
}: {
  transferItems: readonly { id: string; value: string }[];
  locked: boolean;
  onRemove: (id: string) => void;
}) {
  if (transferItems.length === 0) return null;
  return (
    <ul className="mt-4 flex flex-wrap gap-2" data-testid="transfer-items">
      {transferItems.map((item) => (
        <li key={item.id} className="max-w-full">
          <Chip
            removeLabel={`${strings.transfer.remove}: ${item.value}`}
            onRemove={locked ? undefined : () => onRemove(item.id)}
          >
            {item.value}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

function SourceEntry({
  source,
  itemCount,
  onAdd,
  onSend,
}: {
  source: TransferSource | null;
  itemCount: number;
  onAdd: (value: string) => void;
  onSend: () => void;
}) {
  const [value, setValue] = useState("");
  const canSend = source === "profile" || itemCount > 0;
  const showList = source === "name" || source === "number";

  function add() {
    const next = value;
    setValue("");
    onAdd(next);
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {showList && (
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">
              {source === "name" ? strings.transfer.kindName : strings.transfer.kindNumber}
            </span>
            <input
              data-testid="transfer-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={source === "name" ? strings.transfer.kindName : strings.transfer.kindNumber}
              className={fieldClass}
            />
          </label>
          <button type="button" data-testid="transfer-add" className={secondaryClass} onClick={add} disabled={value.trim().length === 0}>
            {strings.transfer.add}
          </button>
        </div>
      )}
      <button type="button" data-testid="transfer-send-source" className={`${primaryClass} w-full`} onClick={onSend} disabled={!canSend}>
        {strings.card.next}
      </button>
      {!canSend && <p className="text-sm text-foreground-muted">{source ? strings.transfer.needOne : strings.transfer.needChoice}</p>}
    </div>
  );
}

function PharmacyForm({
  transfer,
  onUpdate,
  onSend,
}: {
  transfer: NonNullable<ServiceCardEntry["transfer"]>;
  onUpdate: (pharmacy: { name: string; phone: string; address: string }) => void;
  onSend: () => void;
}) {
  const pharmacy = transfer.pharmacy;
  const ready =
    transfer.pharmacyMode === "search"
      ? pharmacy.name.trim().length > 0
      : transfer.pharmacyMode === "details" &&
        pharmacy.name.trim().length > 0 &&
        pharmacy.phone.trim().length > 0 &&
        pharmacy.address.trim().length > 0;

  if (!transfer.pharmacyMode) {
    return <p className="mt-3 text-xs text-foreground-muted">{strings.transfer.needPharmacyChoice}</p>;
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyName}</span>
        <input
          data-testid="transfer-pharmacy-name"
          value={pharmacy.name}
          onChange={(event) => onUpdate({ ...pharmacy, name: event.target.value })}
          placeholder={transfer.pharmacyMode === "search" ? strings.transfer.pharmacyNameHint : undefined}
          className={fieldClass}
        />
      </label>
      {transfer.pharmacyMode === "details" && (
        <>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyPhone}</span>
            <input
              data-testid="transfer-pharmacy-phone"
              value={pharmacy.phone}
              onChange={(event) => onUpdate({ ...pharmacy, phone: event.target.value })}
              autoComplete="tel"
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyAddress}</span>
            <textarea
              data-testid="transfer-pharmacy-address"
              value={pharmacy.address}
              onChange={(event) => onUpdate({ ...pharmacy, address: event.target.value })}
              rows={3}
              className={fieldClass}
            />
          </label>
        </>
      )}
      <button type="button" data-testid="transfer-send-pharmacy" className={primaryClass} onClick={onSend} disabled={!ready}>
        {strings.card.next}
      </button>
      {!ready && (
        <p className="text-xs text-foreground-muted">
          {transfer.pharmacyMode === "search" ? strings.transfer.needPharmacyName : strings.transfer.needPharmacyDetails}
        </p>
      )}
    </div>
  );
}

function PharmacySummary({
  transfer,
  onEdit,
}: {
  transfer: NonNullable<ServiceCardEntry["transfer"]>;
  onEdit: () => void;
}) {
  return (
    <div className="mt-3">
      <dl className="flex flex-col gap-2" data-testid="transfer-pharmacy-summary">
        <div className="rounded-2xl bg-surface-muted px-3 py-2">
          <dt className="text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyName}</dt>
          <dd>{transfer.pharmacy.name}</dd>
        </div>
        {transfer.pharmacyMode === "details" && (
          <>
            <div className="rounded-2xl bg-surface-muted px-3 py-2">
              <dt className="text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyPhone}</dt>
              <dd>{transfer.pharmacy.phone}</dd>
            </div>
            <div className="rounded-2xl bg-surface-muted px-3 py-2">
              <dt className="text-xs font-medium text-foreground-muted">{strings.transfer.pharmacyAddress}</dt>
              <dd className="whitespace-pre-wrap">{transfer.pharmacy.address}</dd>
            </div>
          </>
        )}
      </dl>
      <button type="button" className={`${secondaryClass} mt-3`} onClick={onEdit}>
        {strings.transfer.change}
      </button>
    </div>
  );
}

