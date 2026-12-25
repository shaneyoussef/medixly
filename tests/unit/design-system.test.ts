import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The website's design system: tokens.css names every value once. */
const read = (path: string) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = read("public/landing/tokens.css");
const sheets = ["public/landing/system.css", "public/landing/style.css"];
const names = new Set([...tokens.matchAll(/(--[\w-]+):/g)].map((match) => match[1]));

describe("the design system", () => {
  it.each(sheets)("%s takes its colours from the tokens", (path) => {
    expect(read(path).match(/#[0-9a-f]{3,8}\b(?=[^{}]*\})|\b(?:rgb|hsl)a?\(/gi) ?? []).toEqual([]);
  });

  it.each([...sheets, "design-system/index.html"])("%s uses only tokens that exist", (path) => {
    const used = [...read(path).matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((name) => !names.has(name))).toEqual([]);
  });

  it("shows every colour and type size on the sample page, with its real value", () => {
    const page = read("design-system/index.html");
    const colours = [...tokens.matchAll(/(--[\w-]+):(#[0-9a-f]{3}|#[0-9a-f]{6});/gi)].map((match) => match[1]);
    const sizes = [...names].filter((name) => name.startsWith("--type-"));
    expect([...colours, ...sizes].filter((name) => !page.includes(`<code>${name}`))).toEqual([]);

    const long = (hex: string) => (hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex);
    for (const [, name, value] of page.matchAll(/<code>(--[\w-]+)<br>(#[0-9a-f]{6})/g)) {
      expect(long(tokens.match(new RegExp(`${name}:(#[0-9a-f]+)`))![1]), name).toBe(value);
    }
  });
});
