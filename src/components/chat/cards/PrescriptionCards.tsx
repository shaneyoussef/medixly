"use client";

import { useEffect, useRef, useState } from "react";
import { strings } from "@/lib/i18n/strings";
import { acceptPhoto, type PrescriptionKind, type PrescriptionPhotoMode } from "@/lib/chat/prescription";
import type { ServiceCardEntry } from "@/lib/chat/state";
import { DeliveryDetailsCard } from "./DeliveryDetailsCard";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { primaryClass, secondaryClass, StepTitle, ChoiceButton } from "./ui";

export function PrescriptionCards({
  entry,
  onChooseKind,
  onSendKind,
  onEditKind,
  onChoosePhotoMode,
  onAttachPhoto,
  onSendPhoto,
  onEditPhoto,
  onChooseFulfillment,
  onAdvance,
  onUpdateDelivery,
  onConfirmDelivery,
  onEditDelivery,
  onDiscard,
}: {
  entry: ServiceCardEntry;
  onChooseKind: (kind: PrescriptionKind) => void;
  onSendKind: () => void;
  onEditKind: () => void;
  onChoosePhotoMode: (mode: PrescriptionPhotoMode) => void;
  onAttachPhoto: (name: string) => void;
  onSendPhoto: () => void;
  onEditPhoto: () => void;
  onChooseFulfillment: (fulfillment: "pickup" | "delivery") => void;
  onAdvance: () => void;
  onUpdateDelivery: (delivery: { phone: string; address: string; notes: string }) => void;
  onConfirmDelivery: () => void;
  onEditDelivery: () => void;
  onDiscard: () => void;
}) {
  const prescription = entry.prescription;
  if (!prescription) return null;

  const kindLocked = prescription.step !== "kind";
  const photoLocked = prescription.step !== "kind" && prescription.step !== "photo";
  const submitted = prescription.step === "confirmed";

  return (
    <div className="flex flex-col gap-3">
      <div>
        <ServiceCardFrame
          serviceId="NEW_PRESCRIPTION"
          phase={kindLocked ? "review" : "input"}
          progress={submitted ? "submitted" : kindLocked ? "completed" : "open"}
          testId="prescription-kind"
          active={prescription.step === "kind"}
          showDraftWarning={!kindLocked}
          onDiscard={entry.status === "open" ? onDiscard : undefined}
        >
          <StepTitle title={strings.prescription.kindTitle} body={strings.prescription.kindBody} />
          <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={strings.prescription.kindTitle}>
            <ChoiceButton
              testId="prescription-kind-new"
              pressed={prescription.kind === "new"}
              disabled={kindLocked}
              onClick={() => onChooseKind("new")}
            >
              {strings.prescription.newMedication}
            </ChoiceButton>
            <ChoiceButton
              testId="prescription-kind-renewal"
              pressed={prescription.kind === "renewal"}
              disabled={kindLocked}
              onClick={() => onChooseKind("renewal")}
            >
              {strings.prescription.renewal}
            </ChoiceButton>
          </div>
          {kindLocked ? (
            <div className="mt-3">
              <button type="button" className={secondaryClass} onClick={onEditKind}>
                {strings.prescription.change}
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                data-testid="prescription-send-kind"
                className={primaryClass}
                onClick={onSendKind}
                disabled={prescription.kind === null}
              >
                {strings.card.next}
              </button>
              {prescription.kind === null && (
                <p className="text-xs text-foreground-muted">{strings.prescription.needKind}</p>
              )}
            </div>
          )}
        </ServiceCardFrame>
      </div>

      {prescription.step !== "kind" && (
        <div>
          <ServiceCardFrame
            serviceId="NEW_PRESCRIPTION"
            phase={photoLocked ? "review" : "input"}
            progress={submitted ? "submitted" : photoLocked ? "completed" : "open"}
            testId="prescription-photo"
            active={prescription.step === "photo"}
            showDraftWarning={prescription.step === "photo"}
          >
            <StepTitle title={strings.prescription.photoTitle} body={strings.prescription.photoBody} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <ChoiceButton
                testId="prescription-mode-upload"
                pressed={prescription.photoMode === "upload"}
                disabled={photoLocked}
                onClick={() => onChoosePhotoMode("upload")}
              >
                {strings.prescription.upload}
              </ChoiceButton>
              <ChoiceButton
                testId="prescription-mode-camera"
                pressed={prescription.photoMode === "camera"}
                disabled={photoLocked}
                onClick={() => onChoosePhotoMode("camera")}
              >
                {strings.prescription.camera}
              </ChoiceButton>
            </div>
            {photoLocked ? (
              <div className="mt-3">
                {prescription.photo && (
                  <p className="rounded-2xl bg-surface-muted px-3 py-2 text-sm" data-testid="prescription-file-name">
                    {prescription.photo.name}
                  </p>
                )}
                <button type="button" className={`${secondaryClass} mt-3`} onClick={onEditPhoto}>
                  {strings.prescription.change}
                </button>
              </div>
            ) : (
              <PhotoForm
                key={prescription.photoMode ?? "none"}
                mode={prescription.photoMode}
                fileName={prescription.photo?.name ?? null}
                onAttach={onAttachPhoto}
                onSend={onSendPhoto}
              />
            )}
          </ServiceCardFrame>
        </div>
      )}

      {prescription.step !== "kind" && prescription.step !== "photo" && (
        <div>
          <ServiceCardFrame
            serviceId="NEW_PRESCRIPTION"
            phase={prescription.step === "fulfillment" ? "input" : "review"}
            progress={submitted ? "submitted" : prescription.step === "fulfillment" ? "open" : "completed"}
            testId="prescription-fulfillment"
            active={prescription.step === "fulfillment"}
            showDraftWarning={prescription.step === "fulfillment" || prescription.fulfillment === "pickup"}
          >
            <StepTitle title={strings.prescription.fulfillmentTitle} body={strings.prescription.fulfillmentBody} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <ChoiceButton
                testId="prescription-pickup"
                pressed={prescription.fulfillment === "pickup"}
                disabled={prescription.deliveryConfirmed}
                onClick={() => onChooseFulfillment("pickup")}
              >
                {strings.prescription.pickup}
              </ChoiceButton>
              <ChoiceButton
                testId="prescription-delivery"
                pressed={prescription.fulfillment === "delivery"}
                disabled={prescription.deliveryConfirmed}
                onClick={() => onChooseFulfillment("delivery")}
              >
                {strings.prescription.delivery}
              </ChoiceButton>
            </div>
            {prescription.step === "fulfillment" && (
              <button
                type="button"
                data-testid="prescription-advance"
                className={`${primaryClass} mt-3`}
                disabled={prescription.fulfillment === null}
                onClick={onAdvance}
              >
                {prescription.fulfillment === "pickup" ? strings.card.submit : strings.card.next}
              </button>
            )}
          </ServiceCardFrame>
        </div>
      )}

      {prescription.fulfillment === "pickup" && prescription.step === "confirmed" && (
        <div
          data-testid="prescription-pickup-message"
          data-fill-card="true"
          className="max-w-[85%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5"
        >
          <p className="text-xs font-medium text-foreground-muted">Pharmacy</p>
          <p className="mt-0.5 text-sm">{strings.prescription.pickupMessage}</p>
        </div>
      )}

      {(prescription.step === "delivery" ||
        (prescription.step === "confirmed" && prescription.fulfillment === "delivery")) && (
        <div>
          <DeliveryDetailsCard
            serviceId="NEW_PRESCRIPTION"
            delivery={prescription.delivery}
            confirmed={prescription.deliveryConfirmed}
            onUpdate={onUpdateDelivery}
            onConfirm={onConfirmDelivery}
            onEdit={onEditDelivery}
            testIds={{
              card: "prescription-delivery-card",
              phone: "prescription-phone",
              address: "prescription-address",
              notes: "prescription-notes",
              confirm: "prescription-confirm",
              edit: "prescription-delivery-edit",
              confirmed: "prescription-confirmed",
            }}
          />
        </div>
      )}
    </div>
  );
}

function PhotoPreview({ url }: { url: string }) {
  return (
    // The picture exists only in this tab, so it is not sent through the image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" data-testid="prescription-preview" className="max-h-48 w-full rounded-2xl object-contain" />
  );
}

function PhotoForm({
  mode,
  fileName,
  onAttach,
  onSend,
}: {
  mode: PrescriptionPhotoMode | null;
  fileName: string | null;
  onAttach: (name: string) => void;
  onSend: () => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewRef.current && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  function onFile(file: File | undefined) {
    if (!file || !mode) return;
    if (!acceptPhoto(mode, file)) {
      setError(strings.prescription.fileRejected);
      return;
    }
    setError(null);
    onAttach(file.name);
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    if (previewRef.current && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
    setPreviewUrl(url);
  }

  if (!mode) {
    return <p className="mt-3 text-xs text-foreground-muted">{strings.prescription.needPhotoChoice}</p>;
  }

  const imagePreview = previewUrl !== null && !fileName?.toLowerCase().endsWith(".pdf");

  return (
    <div className="mt-3 flex flex-col gap-3">
      <label className={secondaryClass}>
        {mode === "camera" ? strings.prescription.camera : strings.prescription.chooseFile}
        <input
          data-testid="prescription-file"
          type="file"
          accept={mode === "camera" ? "image/*" : "image/*,application/pdf"}
          capture={mode === "camera" ? "environment" : undefined}
          className="absolute h-px w-px overflow-hidden opacity-0"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            onFile(file);
          }}
        />
      </label>
      {imagePreview && previewUrl && <PhotoPreview url={previewUrl} />}
      {fileName && (
        <p className="text-sm" data-testid="prescription-file-name">
          {fileName}
        </p>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
      <button
        type="button"
        data-testid="prescription-send-photo"
        className={primaryClass}
        onClick={onSend}
        disabled={fileName === null}
      >
        {strings.card.next}
      </button>
      {fileName === null && !error && <p className="text-xs text-foreground-muted">{strings.prescription.needPhoto}</p>}
    </div>
  );
}

