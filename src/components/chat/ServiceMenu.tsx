"use client";

import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";
import { SERVICES, SERVICE_MENU_ORDER, type ServiceDefinition, type ServiceId } from "@/lib/services/registry";

const isBuilt = (service: ServiceDefinition) => service.buildState !== "not_built";

function SoonTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-line-strong px-1.5 py-px text-[10px] leading-4 font-semibold tracking-normal whitespace-nowrap text-foreground-soft">
      {strings.composer.serviceSoon}
    </span>
  );
}

export function ServiceMenu({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (serviceId: ServiceId) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={strings.composer.serviceMenuTitle} side="full" describedBy="service-menu-hint">
      <ServiceList
        choose={(id) => {
          onSelect(id);
          onClose();
        }}
      />
    </Sheet>
  );
}

/* A full-screen, big-type list in the same style as the side menu. */
function ServiceList({ choose }: { choose: (id: ServiceId) => void }) {
  return (
    <>
      <p id="service-menu-hint" className="mt-2 text-[15px] leading-[21px] text-foreground-muted">
        {strings.composer.serviceMenuHint}
      </p>
      <ul className="mt-6 flex flex-col">
        {SERVICE_MENU_ORDER.map((id, index) => {
          const service = SERVICES[id];
          return (
            <li key={id} className="border-t border-hairline last:border-b">
              <button
                type="button"
                data-testid={`service-option-${id}`}
                onClick={() => choose(id)}
                className="press group flex w-full items-baseline gap-4 py-3.5 text-left"
              >
                <span className="w-6 shrink-0 text-[13px] font-semibold text-brand-ink tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center gap-2 text-[24px] leading-7 font-bold tracking-[-0.03em] ${
                      isBuilt(service) ? "" : "text-foreground-muted"
                    }`}
                  >
                    {service.label}
                    {!isBuilt(service) && <SoonTag />}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-foreground-muted">{service.summary}</span>
                </span>
                <Icon name="chevron" className="size-4 shrink-0 self-center text-foreground-muted" />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
