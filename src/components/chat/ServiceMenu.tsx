"use client";

import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";
import { SERVICES, SERVICE_MENU_ORDER, type ServiceDefinition, type ServiceId } from "@/lib/services/registry";

const isBuilt = (service: ServiceDefinition) => service.buildState !== "not_built";

function SoonTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-line-strong px-2 font-sans text-xs font-semibold tracking-normal whitespace-nowrap text-foreground-soft">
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

/* A full-screen list in the style of the website's services: ink, with big names. */
function ServiceList({ choose }: { choose: (id: ServiceId) => void }) {
  return (
    <>
      <p id="service-menu-hint" className="mt-2 text-sm text-foreground-muted">
        {strings.composer.serviceMenuHint}
      </p>
      <ul className="mt-5 flex flex-col">
        {SERVICE_MENU_ORDER.map((id) => {
          const service = SERVICES[id];
          return (
            <li key={id} className="border-t border-hairline last:border-b">
              <button
                type="button"
                data-testid={`service-option-${id}`}
                onClick={() => choose(id)}
                className="press group flex w-full items-center gap-4 py-4 text-left"
              >
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-panel text-brand-ink">
                  <Icon name={service.icon} className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center gap-2 display text-[1.625rem] leading-[1.1] group-hover:text-gold-pale ${
                      isBuilt(service) ? "" : "text-foreground-muted"
                    }`}
                  >
                    {service.label}
                    {!isBuilt(service) && <SoonTag />}
                  </span>
                  <span className="mt-1 block text-sm text-foreground-muted">{service.summary}</span>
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
