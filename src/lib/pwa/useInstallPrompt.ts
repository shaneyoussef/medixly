"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallSupport = "prompt" | "ios-manual" | "installed" | "unsupported";

const STANDALONE_QUERY = "(display-mode: standalone)";

function subscribeStandalone(onChange: () => void): () => void {
  const media = window.matchMedia(STANDALONE_QUERY);
  media.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function isStandalone(): boolean {
  return (
    window.matchMedia(STANDALONE_QUERY).matches ||
    // iOS Safari reports installed state on navigator, not display-mode.
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** User agent never changes, so there is nothing to subscribe to. */
function subscribeNothing(): () => void {
  return () => {};
}

function isIosDevice(): boolean {
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent);
}

/**
 * PWA install behaviour differs per device: Chromium fires a prompt event,
 * iOS Safari requires the Share sheet, and everything else can only be
 * bookmarked. The UI shows help that matches the device instead of a button
 * that does nothing.
 */
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  const standalone = useSyncExternalStore(subscribeStandalone, isStandalone, () => false);
  const ios = useSyncExternalStore(subscribeNothing, isIosDevice, () => false);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }, [deferred]);

  const support: InstallSupport = standalone
    ? "installed"
    : deferred
      ? "prompt"
      : ios
        ? "ios-manual"
        : "unsupported";

  return { support, promptInstall };
}
