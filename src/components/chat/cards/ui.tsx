"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Shared building blocks for every service card, so each card looks the same.
 * Styles follow docs/DESIGN.md.
 */

/** Text input or select inside a card. */
export const fieldClass = "field w-full";

/** The main action of a step (Next, Submit, Confirm). */
export const primaryClass = "btn";

/** A quieter action (Add, Change, Edit). */
export const secondaryClass = "btn-quiet";

/** A step's question and its one-line explanation. */
export function StepTitle({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h4 className="display text-heading">{title}</h4>
      <p className="mt-2 mb-2 text-sm text-foreground-soft">{body}</p>
    </div>
  );
}

/** One of two or three equal choices (Pick up / Delivery). */
export function ChoiceButton({
  children,
  pressed,
  disabled,
  onClick,
  testId,
}: {
  children: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={
        pressed
          ? "btn"
          : "btn-quiet"
      }
    >
      {children}
    </button>
  );
}

/** A pill track holding a small set of ChoiceButton-like segments. */
export function SegmentedControl({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col rounded-full bg-surface p-1 shadow-[inset_0_0_0_1px_var(--border-strong)]"
    >
      {children}
    </div>
  );
}

/** One segment of a SegmentedControl. */
export function Segment({
  children,
  pressed,
  onClick,
  testId,
}: {
  children: string;
  pressed: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      onClick={onClick}
      className={
        pressed
          ? "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full bg-brand px-2 text-xs font-semibold text-brand-contrast"
          : "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-2 text-xs font-semibold text-foreground-soft"
      }
    >
      {children}
    </button>
  );
}

/** A removable item the patient added, shown as a white pill. */
export function Chip({
  children,
  removeLabel,
  onRemove,
}: {
  children: ReactNode;
  removeLabel?: string;
  onRemove?: () => void;
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-surface py-1.5 pr-1.5 pl-3 text-xs font-semibold">
      <span className="min-w-0 break-words">{children}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-surface-muted"
        >
          <Icon name="close" className="size-3" />
        </button>
      ) : (
        <span className="w-2" />
      )}
    </span>
  );
}
