"use client";

import { useEffect, useState } from "react";

export interface KeyboardFrame {
  readonly height: number | null;
  readonly width: number | null;
  readonly offsetTop: number;
  readonly offsetLeft: number;
}

/**
 * The part of the screen that is still visible when the keyboard is open.
 * iOS does not shrink `100dvh`, so the chat shell follows `visualViewport`
 * instead of sitting underneath the keyboard.
 */
export function useKeyboardFrame(): KeyboardFrame {
  const [frame, setFrame] = useState<KeyboardFrame>({
    height: null,
    width: null,
    offsetTop: 0,
    offsetLeft: 0,
  });

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => {
      setFrame({
        height: viewport.height,
        width: viewport.width,
        offsetTop: viewport.offsetTop,
        offsetLeft: viewport.offsetLeft,
      });
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  return frame;
}
