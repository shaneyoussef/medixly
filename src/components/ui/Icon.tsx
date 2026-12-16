import type { IconKey } from "@/lib/services/registry";
import { SERVICE_ICON_PATHS, type ServiceIconName } from "./serviceIcons";

const PATHS: Record<Exclude<IconKey, ServiceIconName> | "plus" | "close" | "burger" | "phone" | "install" | "send" | "arrowUp" | "more" | "wave" | "chevronDown" | "check" | "alert" | "chevron" | "eye" | "eyeOff" | "lock" | "mic" | "micOff" | "videoOff" | "flip" | "hangup", string> = {
  refill: "M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6M18 3v4h-4M6 21v-4h4",
  chat: "M21 12a8 8 0 0 1-8 8H4l2.2-2.6A8 8 0 1 1 21 12Z",
  camera: "M3 8.5A2.5 2.5 0 0 1 5.5 6H7l1.2-2h7.6L17 6h1.5A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-8Zm9 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  transfer: "M4 8h13l-3-3M20 16H7l3 3",
  question: "M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.8.4-1.4 1-1.4 2M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  cart: "M3 4h2l2.2 10.4A2 2 0 0 0 9.2 16h7.9a2 2 0 0 0 2-1.6L21 8H6M9 20h.01M17 20h.01",
  syringe: "m14 5 5 5M17 2l5 5M12 7l5 5-7.5 7.5-2.5.5.5-2.5L12 7ZM4 20l2.5-2.5",
  clipboard: "M9 4h6v3H9V4Zm-1 1H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H16M9 12h6M9 16h4",
  video: "M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9A1.5 1.5 0 0 1 13.5 18h-9A1.5 1.5 0 0 1 3 16.5v-9ZM15 10.5 21 7v10l-6-3.5v-3Z",
  coverage: "M12 3l7 3v5.5c0 4.3-2.9 8.2-7 9.5-4.1-1.3-7-5.2-7-9.5V6l7-3Zm-2.5 9 2 2 3.5-4",
  return: "M8 6h9a4 4 0 0 1 0 8H5m0 0 3-3m-3 3 3 3",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  burger: "M4 9h16M4 15h11",
  phone: "M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 6.5 6.5L17 13l4 1.5v3A2.5 2.5 0 0 1 18.5 20 15.5 15.5 0 0 1 4 5.5 2.5 2.5 0 0 1 6.5 3Z",
  install: "M12 4v10m0 0 4-4m-4 4-4-4M4 18h16",
  send: "m4 12 16-7-7 16-2.5-6.5L4 12Z",
  arrowUp: "M12 19V5m0 0-6 6m6-6 6 6",
  wave: "M4 10.5v3M8 7.5v9M12 4.5v15M16 7.5v9M20 10.5v3",
  chevronDown: "m6 9 6 6 6-6",
  more: "M5.1 12a.9.9 0 1 0 1.8 0 .9.9 0 1 0-1.8 0ZM11.1 12a.9.9 0 1 0 1.8 0 .9.9 0 1 0-1.8 0ZM17.1 12a.9.9 0 1 0 1.8 0 .9.9 0 1 0-1.8 0Z",
  check: "m5 13 4 4L19 7",
  alert: "M12 8v5m0 3h.01M10.3 3.8 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z",
  chevron: "m9 6 6 6-6 6",
  eye: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  eyeOff: "m3 3 18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.1A9.9 9.9 0 0 1 12 4.9c6.4 0 10 7.1 10 7.1a17 17 0 0 1-3.2 3.8M6.2 6.7A16.6 16.6 0 0 0 2 12s3.6 6 10 6c1.2 0 2.3-.2 3.3-.6",
  lock: "M8 11V8a4 4 0 0 1 8 0v3M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-6A1.5 1.5 0 0 1 6.5 11Z",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3",
  micOff: "m3 3 18 18M9 9v3a3 3 0 0 0 4.6 2.5M15 11.5V6a3 3 0 0 0-5.7-1.3M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M18.5 11.5a6.4 6.4 0 0 1-.5 2.4M12 18v3",
  videoOff: "m3 3 18 18M15 10.5 21 7v10l-3-1.7M13.5 18h-9A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6H6m3 0h4.5A1.5 1.5 0 0 1 15 7.5V12",
  flip: "M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5",
  hangup: "M3.2 13.6a13 13 0 0 1 17.6 0l-.9 2.9-3.6-.8-.4-2.4a9.6 9.6 0 0 0-7.8 0l-.4 2.4-3.6.8-.9-2.9Z",
};

export type IconName = keyof typeof PATHS | ServiceIconName;

function isServiceIcon(name: IconName): name is ServiceIconName {
  return name in SERVICE_ICON_PATHS;
}

export function Icon({
  name,
  className = "size-5",
}: {
  name: IconName;
  className?: string;
}) {
  if (isServiceIcon(name)) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" focusable="false">
        <path fillRule="evenodd" d={SERVICE_ICON_PATHS[name]} />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
