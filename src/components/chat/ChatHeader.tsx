"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { strings } from "@/lib/i18n/strings";
import { SYNTHETIC_PHARMACY, patientCanChoosePharmacist } from "@/lib/fixtures/synthetic";
import type { InstallSupport } from "@/lib/pwa/useInstallPrompt";

// Header controls sit on the frosted header strip, so they are clear glass
// with a thin outline rather than a second blurred layer.
const circleButton =
  "glass-chip pointer-events-auto inline-flex size-11 items-center justify-center rounded-full text-foreground";
const capsuleButton =
  "inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-foreground/5 active:bg-foreground/10";

export function ChatHeader({
  onOpenMenu,
  onOpenInstall,
  onOpenPharmacist,
  installSupport,
}: {
  onOpenMenu: () => void;
  onOpenInstall: () => void;
  onOpenPharmacist: () => void;
  installSupport: InstallSupport;
}) {
  return (
    <header
      className="pointer-events-none relative flex items-center justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2"
      style={{ minHeight: "var(--header-height)" }}
    >
      <button type="button" className={circleButton} onClick={onOpenMenu} aria-label={strings.header.openMenu}>
        <Icon name="burger" className="size-5" />
      </button>

      {/* Centred independently of the side buttons so the name never shifts. */}
      <div className="pointer-events-none absolute inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] flex h-11 items-center justify-center">
        <Logo />
      </div>

      <div className="glass-chip pointer-events-auto relative flex h-11 items-center gap-0.5 rounded-full px-0.5">
        <a className={capsuleButton} href={`tel:${SYNTHETIC_PHARMACY.phone}`} aria-label={strings.header.callPharmacy}>
          <Icon name="phone" className="size-[18px]" />
        </a>
        <MoreMenu
          onOpenInstall={onOpenInstall}
          onOpenPharmacist={onOpenPharmacist}
          showInstall={installSupport !== "installed"}
        />
      </div>
    </header>
  );
}

interface MoreItem {
  label: string;
  icon: IconName;
  href?: string;
  onSelect?: () => void;
}

/** The ⋯ button and its small glass menu, anchored under the capsule. */
function MoreMenu({
  onOpenInstall,
  onOpenPharmacist,
  showInstall,
}: {
  onOpenInstall: () => void;
  onOpenPharmacist: () => void;
  showInstall: boolean;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const items: MoreItem[] = [
    { label: strings.menu.account, icon: "question", href: "/account" },
    ...(patientCanChoosePharmacist()
      ? [{ label: strings.menu.pharmacist, icon: "chat" as const, onSelect: onOpenPharmacist }]
      : []),
    ...(showInstall ? [{ label: strings.menu.install, icon: "install" as const, onSelect: onOpenInstall }] : []),
  ];

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const entries = () => Array.from(menu?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? []);
    entries()[0]?.focus();

    const close = (restoreFocus: boolean) => {
      setOpen(false);
      if (restoreFocus) buttonRef.current?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return;
      }
      if (event.key === "Tab") {
        close(false);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const list = entries();
      const index = list.indexOf(document.activeElement as HTMLElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      list[(index + step + list.length) % list.length]?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const itemClass =
    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] text-foreground outline-offset-[-2px] hover:bg-foreground/5 focus-visible:bg-foreground/5";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={capsuleButton}
        aria-label={strings.header.more}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid="header-more"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="more" className="size-5" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={strings.header.more}
          className="glass glass-sheet-enter absolute top-[calc(100%+0.5rem)] right-0 z-30 w-60 rounded-[22px] p-1.5"
        >
          {items.map((item) =>
            item.href ? (
              <Link key={item.label} href={item.href} role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
                <Icon name={item.icon} className="size-5 text-brand-ink" />
                {item.label}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={itemClass}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                <Icon name={item.icon} className="size-5 text-brand-ink" />
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </>
  );
}
