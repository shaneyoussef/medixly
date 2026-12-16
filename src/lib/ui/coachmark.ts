"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Remembers only that the first-use coachmark was dismissed.
 *
 * This is a non-clinical UI flag — a single boolean. No patient details and no
 * service card answers are ever written to browser storage.
 */
const COACHMARK_KEY = "medixly.ui.coachmark.plus.v1";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(COACHMARK_KEY) === "1";
  } catch {
    // Blocked or private storage: show the coachmark rather than fail.
    return false;
  }
}

export function useCoachmark() {
  // Treated as dismissed during server render and hydration so the coachmark
  // never flashes before we know whether it was already seen.
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(COACHMARK_KEY, "1");
    } catch {
      // Nothing to recover: the coachmark simply reappears next visit.
    }
    for (const listener of listeners) listener();
  }, []);

  return { visible: !dismissed, dismiss };
}
