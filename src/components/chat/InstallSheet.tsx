"use client";

import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";
import type { InstallSupport } from "@/lib/pwa/useInstallPrompt";

export function InstallSheet({
  open,
  onClose,
  support,
  onInstall,
}: {
  open: boolean;
  onClose: () => void;
  support: InstallSupport;
  onInstall: () => void;
}) {
  const body =
    support === "prompt"
      ? strings.install.androidBody
      : support === "ios-manual"
        ? strings.install.iosBody
        : support === "installed"
          ? strings.install.done
          : strings.install.unsupportedBody;

  return (
    <Sheet open={open} onClose={onClose} title={strings.install.title}>
      <p className="pb-4 text-sm text-foreground-muted">{body}</p>
      {support === "prompt" && (
        <button
          type="button"
          onClick={() => {
            void onInstall();
            onClose();
          }}
          className="btn mb-2 w-full"
        >
          {strings.install.action}
        </button>
      )}
    </Sheet>
  );
}
