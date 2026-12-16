import { describe, expect, it } from "vitest";
import { FEEDBACK_MAX, parseFeedback } from "@/lib/feedback/validate";

describe("parseFeedback", () => {
  it("accepts and trims a note", () => {
    expect(parseFeedback({ message: "  Please add Saturday pickup  " })).toEqual({ ok: true, message: "Please add Saturday pickup", email: null });
  });

  it("keeps an optional reply email, and treats blank as none", () => {
    expect(parseFeedback({ message: "Hi", email: " sam@example.org " })).toEqual({ ok: true, message: "Hi", email: "sam@example.org" });
    expect(parseFeedback({ message: "Hi", email: "" })).toEqual({ ok: true, message: "Hi", email: null });
  });

  it("rejects a reply email that is not an address", () => {
    expect(parseFeedback({ message: "Hi", email: "oops" })).toEqual({ ok: false, error: "email" });
    expect(parseFeedback({ message: "Hi", email: "a@" + "b".repeat(260) })).toEqual({ ok: false, error: "email" });
  });

  it("rejects an empty note", () => {
    expect(parseFeedback({ message: "   " })).toEqual({ ok: false, error: "empty" });
  });

  it("rejects a note over the limit", () => {
    expect(parseFeedback({ message: "x".repeat(FEEDBACK_MAX + 1) })).toEqual({ ok: false, error: "too_long" });
  });

  it("rejects anything that is not a note", () => {
    expect(parseFeedback(null)).toEqual({ ok: false, error: "invalid" });
    expect(parseFeedback({ message: 42 })).toEqual({ ok: false, error: "invalid" });
  });
});
