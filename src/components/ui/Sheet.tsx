"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal surface used for the menu, the service list and the pharmacist picker.
 * Handles Escape, backdrop dismissal, focus capture and focus restore so the
 * whole shell stays usable with a keyboard and a screen reader.
 */
export function Sheet({
  open,
  onClose,
  title,
  side = "bottom",
  children,
  describedBy,
  quietTitle = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** "full" covers the whole screen in ink, like the website's dark sections. */
  side?: "bottom" | "left" | "full";
  children: ReactNode;
  describedBy?: string;
  /** A small title, for a list whose own words are the big ones. */
  quietTitle?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;

    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      restoreRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  if (side === "full") {
    return (
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className="navy sheet-enter fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background"
      >
        <div className="flex items-center justify-between px-6 pt-[max(1rem,env(safe-area-inset-top))]">
          <span aria-hidden="true">
            <Logo />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="chip inline-flex size-11 items-center justify-center rounded-full text-foreground"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-6 pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <h2 id={titleId} className={quietTitle ? "text-sm font-bold" : "display text-title"}>
            {title}
          </h2>
          {children}
        </div>
      </div>
    );
  }

  const panelPosition =
    side === "bottom"
      ? "inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] mx-auto max-h-[85dvh] max-w-2xl rounded-[var(--round-card)]"
      : "top-[max(0.5rem,env(safe-area-inset-top))] bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-2 w-[min(20rem,85vw)] rounded-[var(--round-card)]";

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        className="scrim-enter absolute inset-0 bg-[var(--scrim)]"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className={`floating sheet-enter absolute overflow-y-auto ${panelPosition}`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-surface px-5 pt-5 pb-2">
          <h2 id={titleId} className="display text-heading">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="chip inline-flex size-11 items-center justify-center rounded-full text-foreground"
          >
            <Icon name="close" className="size-3.5" />
          </button>
        </div>
        <div className="px-5 pt-1 pb-4">{children}</div>
      </div>
    </div>
  );
}

