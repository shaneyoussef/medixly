"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Shared building blocks for every service card, so each card looks the same.
 * Styles follow docs/DESIGN.md.
 */

/** Text input or select inside a card. */
export const fieldClass =
  "h-10 w-full rounded-[13px] border border-line bg-background px-3 text-base outline-none hover:border-line-strong focus:border-brand";

/** The main action of a step (Next, Submit, Confirm). */
export const primaryClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-brand px-5 text-[15px] font-semibold text-brand-contrast transition-colors disabled:bg-surface-muted disabled:text-foreground-muted";

/** A quieter action (Add, Change, Edit). */
export const secondaryClass =
  "inline-flex h-10 items-center justify-center rounded-full border border-line px-4 text-[15px] font-semibold transition-colors hover:border-line-strong disabled:text-foreground-muted";

/** A step's question and its one-line explanation. */
export function StepTitle({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h4 className="display text-[26px] leading-[28px]">{title}</h4>
      <p className="mt-2 text-[14px] leading-5 text-foreground-muted">{body}</p>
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
          ? "inline-flex h-11 items-center justify-center rounded-full bg-brand px-3 text-[15px] font-semibold text-brand-contrast"
          : "inline-flex h-11 items-center justify-center rounded-full border border-line px-3 text-[15px] font-semibold disabled:text-foreground-muted"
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
      className="grid auto-cols-fr grid-flow-col rounded-full border border-line bg-background p-[3px]"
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
          ? "inline-flex h-8 items-center justify-center whitespace-nowrap rounded-full bg-brand px-2 text-[13px] font-semibold text-brand-contrast"
          : "inline-flex h-8 items-center justify-center whitespace-nowrap rounded-full px-2 text-[13px] font-semibold text-foreground-soft"
      }
    >
      {children}
    </button>
  );
}

/** A removable item the patient added, shown as a grey pill. */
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
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-soft py-1.5 pr-1.5 pl-3 text-[13px] font-semibold">
      <span className="min-w-0 break-words">{children}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-surface-muted"
        >
          <Icon name="close" className="size-2.5" />
        </button>
      ) : (
        <span className="w-2" />
      )}
    </span>
  );
}
