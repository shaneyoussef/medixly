import { describe, expect, it } from "vitest";
import { acceptPhoto } from "@/lib/chat/prescription";

describe("prescription photo", () => {
  it("accepts a picture for the camera and a pdf only for upload", () => {
    const picture = { name: "script.jpg", type: "image/jpeg", size: 20 };
    const pdf = { name: "script.pdf", type: "application/pdf", size: 20 };
    expect(acceptPhoto("camera", picture)).toBe(true);
    expect(acceptPhoto("camera", pdf)).toBe(false);
    expect(acceptPhoto("upload", pdf)).toBe(true);
    expect(acceptPhoto("upload", { name: "big.jpg", type: "image/jpeg", size: 9_000_000 })).toBe(false);
  });
});
