"use client";

import { Sheet } from "@/components/ui/Sheet";
import { Icon } from "@/components/ui/Icon";
import { strings } from "@/lib/i18n/strings";
import {
  SYNTHETIC_PHARMACISTS,
  type PharmacistAvailability,
  type SyntheticPharmacist,
} from "@/lib/fixtures/synthetic";

const AVAILABILITY_LABEL: Record<PharmacistAvailability, string> = {
  available: strings.pharmacist.available,
  busy: strings.pharmacist.busy,
  offline: strings.pharmacist.offline,
};

const AVAILABILITY_DOT: Record<PharmacistAvailability, string> = {
  available: "bg-accent",
  busy: "bg-warning",
  offline: "bg-foreground-muted",
};

export function PharmacistAvatar({ pharmacist }: { pharmacist: SyntheticPharmacist }) {
  return (
    <span className="glass-rim relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">
      {pharmacist.initials}
      <span
        className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-surface ${AVAILABILITY_DOT[pharmacist.availability]}`}
      />
    </span>
  );
}

export function PharmacistPanel({
  open,
  onClose,
  preferredId,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  preferredId: string | null;
  onChoose: (id: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={strings.pharmacist.choose}>
      <ul className="flex flex-col gap-1 pb-2">
        {SYNTHETIC_PHARMACISTS.map((pharmacist) => {
          const selected = pharmacist.id === preferredId;
          return (
            <li key={pharmacist.id}>
              <button
                type="button"
                aria-pressed={selected}
                data-testid={`pharmacist-option-${pharmacist.id}`}
                onClick={() => {
                  onChoose(pharmacist.id);
                  onClose();
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-brand-soft ${
                  selected ? "bg-brand-soft" : ""
                }`}
              >
                <PharmacistAvatar pharmacist={pharmacist} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{pharmacist.displayName}</span>
                  <span className="block text-sm text-foreground-muted">
                    {AVAILABILITY_LABEL[pharmacist.availability]}
                  </span>
                </span>
                {selected && <Icon name="check" className="size-5 text-brand-ink" />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="pb-2 text-xs text-foreground-muted">{strings.pharmacist.setDefault}</p>
    </Sheet>
  );
}
