"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  badge?: number;
  clinicalOnly?: boolean;
}

export function StaffNav({ openCount, clinical }: { openCount: number; clinical: boolean }) {
  const pathname = usePathname();

  const items: readonly NavItem[] = ([
    { href: "/staff", label: "Overview", icon: "clipboard" },
    { href: "/staff/inbox", label: "Requests", icon: "chat", badge: openCount, clinicalOnly: true },
    { href: "/staff/messages", label: "Messages", icon: "lock", clinicalOnly: true },
    { href: "/staff/patients", label: "Patients", icon: "question", clinicalOnly: true },
    { href: "/staff/orders", label: "Orders", icon: "cart", clinicalOnly: true },
    { href: "/staff/vaccines", label: "Vaccines", icon: "syringe", clinicalOnly: true },
    { href: "/staff/video", label: "Video", icon: "video", clinicalOnly: true },
    { href: "/staff/settings", label: "Settings", icon: "coverage" },
  ] satisfies NavItem[]).filter((item) => clinical || !item.clinicalOnly);

  return (
    <nav aria-label="Pharmacy dashboard" className="lg:navy lg:rounded-[var(--radius-card)] lg:bg-background dark:lg:bg-panel lg:p-3">
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0">
        {items.map((item) => {
          const active =
            item.href === "/staff" ? pathname === "/staff" : pathname.startsWith(item.href);
          return (
            <li key={item.href} className="shrink-0 lg:shrink">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                data-testid={`nav-${item.label.toLowerCase()}`}
                className={`press flex items-center gap-2.5 min-h-11 rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-brand text-brand-contrast"
                    : "bg-surface-muted text-foreground hover:bg-panel lg:bg-transparent"
                }`}
              >
                <Icon name={item.icon} className="size-5 shrink-0" />
                {item.label}
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                      active ? "bg-background text-foreground lg:bg-ink lg:text-white" : "bg-highlight text-highlight-ink"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
