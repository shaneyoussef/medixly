import { describe, expect, it } from "vitest";
import { centerCard } from "@/components/chat/centerCard";

function rect(top: number, height: number): DOMRect {
  return {
    x: 0,
    y: top,
    top,
    left: 0,
    right: 100,
    bottom: top + height,
    width: 100,
    height,
    toJSON() {
      return {};
    },
  };
}

describe("centerCard", () => {
  it("pushes earlier messages up and keeps the new card at the bottom", () => {
    const scroller = scrollable(20);
    const card = document.createElement("article");
    box(scroller, rect(100, 400));
    box(card, rect(520, 160));

    centerCard(card, scroller);

    // The card bottom is 680 and the frame bottom is 500, so it scrolls by 192.
    expect(card.style.marginTop).toBe("");
    expect(scroller.scrollTop).toBe(212);
  });

  it("leaves a card that already fits where it is", () => {
    const scroller = scrollable(0);
    const card = document.createElement("article");
    box(scroller, rect(100, 400));
    box(card, rect(180, 120));

    centerCard(card, scroller);

    expect(scroller.scrollTop).toBe(0);
  });

  it("starts a tall card at the top without hiding the messages above it", () => {
    const scroller = scrollable(10);
    const card = document.createElement("article");
    box(scroller, rect(80, 300));
    box(card, rect(200, 500));

    centerCard(card, scroller);

    // target top = 92; delta = 200 - 92 = 108
    expect(scroller.scrollTop).toBe(118);
  });
});

function box(element: HTMLElement, value: DOMRect) {
  element.getBoundingClientRect = () => value;
}

function scrollable(start: number): HTMLElement {
  const scroller = document.createElement("div");
  let top = start;
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
  return scroller;
}
