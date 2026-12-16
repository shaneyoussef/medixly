"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequestHistoryList } from "@/components/requests/RequestHistoryList";
import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";
import { patientCanChoosePharmacist } from "@/lib/fixtures/synthetic";
import type { PatientRequest } from "@/lib/requests/history";
import { loadMyRequests } from "@/lib/requests/loadMine";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface MenuViewer {
  readonly isGuest: boolean;
  readonly displayName: string | null;
}

export function AppMenu({
  open,
  onClose,
  onOpenPharmacist,
  onOpenInstall,
  onClearChat,
  viewer,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPharmacist: () => void;
  onOpenInstall: () => void;
  onClearChat: () => void;
  viewer: MenuViewer | null;
}) {
  // The patient's own requests, newest first. Refreshed each time the menu opens.
  const [requests, setRequests] = useState<PatientRequest[] | null>(null);
  useEffect(() => {
    if (!open || !viewer) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    let cancelled = false;
    void loadMyRequests(supabase).then((rows) => {
      if (!cancelled) setRequests(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [open, viewer]);

  // The big words: where patients go most.
  const bigClass =
    "display block w-fit text-left text-[48px] leading-[54px] transition-colors hover:text-brand-ink";
  // The small links along the bottom.
  const smallClass =
    "inline-flex min-h-11 items-center text-[14px] font-medium text-foreground underline-offset-4 hover:underline";

  return (
    <Sheet open={open} onClose={onClose} title={strings.menu.title} side="full">
      {/* The website's paper collage, purely decorative. */}
      <div aria-hidden="true" className="collage fixed">
        <span className="-right-24 top-[19rem] size-56 bg-[var(--collage-red)]" />
        <span className="right-44 top-[22rem] size-20 bg-[var(--collage-yellow)]" />
        <span className="dots right-8 top-28 h-28 w-36" />
      </div>

      <nav className="relative mt-3.5">
        <ul className="flex flex-col gap-1.5">
          <li>
            <Link href="/profile" onClick={onClose} className={bigClass}>
              {strings.menu.bigProfile}
            </Link>
          </li>
          <li>
            <Link href="/activity" onClick={onClose} className={bigClass}>
              {strings.menu.bigRequests}
            </Link>
          </li>
          {patientCanChoosePharmacist() && (
            <li>
              <button
                type="button"
                className={bigClass}
                onClick={() => {
                  onClose();
                  onOpenPharmacist();
                }}
              >
                {strings.menu.bigPharmacist}
              </button>
            </li>
          )}
          <li>
            <Link href="/account" onClick={onClose} className={bigClass}>
              {strings.menu.bigAccount}
            </Link>
          </li>
        </ul>
      </nav>

      {viewer && requests && requests.length > 0 && (
        <section className="relative mt-8 border-t border-hairline pt-4" data-testid="menu-requests">
          <h3 className="eyebrow mb-2">{strings.menu.recentRequests}</h3>
          <RequestHistoryList requests={requests.slice(0, 3)} onNavigate={onClose} compact />
          {requests.length > 3 && (
            <Link href="/activity" onClick={onClose} className={`${smallClass} underline`}>
              {strings.menu.seeAllRequests}
            </Link>
          )}
        </section>
      )}

      <div className="flex-1" />

      <div className="relative mt-10 flex flex-col gap-3.5">
        {viewer && !viewer.isGuest ? (
          <p className="text-[15px] font-medium" data-testid="menu-signed-in">
            {strings.auth.signedInAs} {viewer.displayName ?? ""}
          </p>
        ) : (
          <>
            <p className="text-[15px] leading-[21px] text-foreground-muted">
              {viewer?.isGuest ? strings.auth.guestSession : strings.menu.signedOut}.{" "}
              {strings.menu.guestNote}
            </p>
            <Link
              href="/sign-in"
              onClick={onClose}
              data-testid="menu-sign-in"
              className="press flex h-[54px] items-center justify-center rounded-full bg-brand text-[16px] font-semibold text-brand-contrast"
            >
              {strings.auth.signInTitle}
            </Link>
          </>
        )}

        <div className="flex flex-wrap gap-x-6 border-t border-hairline pt-1.5">
          <button
            type="button"
            className={smallClass}
            onClick={() => {
              onClose();
              onOpenInstall();
            }}
          >
            {strings.menu.install}
          </button>
          <Link href="/privacy" onClick={onClose} className={smallClass}>
            {strings.menu.privacy}
          </Link>
          {/* The website lives at "/" as a static page, so this is a full page load. */}
          <a href="/" className={smallClass}>
            {strings.menu.about}
          </a>
          {/* Only someone with a session has a stored chat to clear. */}
          {viewer && (
            <button
              type="button"
              className={`${smallClass} text-foreground-muted`}
              onClick={() => {
                onClose();
                onClearChat();
              }}
            >
              {strings.menu.clearChat}
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
