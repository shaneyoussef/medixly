import { describe, expect, it } from "vitest";
import {
  codeStepSchema,
  identifierStepSchema,
  normalizePhone,
  parseIdentifier,
  phoneStepSchema,
  safeRedirectPath,
  toFieldErrors,
} from "@/lib/auth/validation";
import { maskEmail, maskPhone } from "@/lib/auth/format";

describe("phone normalization", () => {
  it("accepts the ways a Canadian patient actually types a number", () => {
    for (const input of ["6135550100", "613 555 0100", "(613) 555-0100", "613-555-0100"]) {
      expect(normalizePhone(input)).toBe("+16135550100");
    }
  });

  it("accepts a leading country code with or without a plus", () => {
    expect(normalizePhone("16135550100")).toBe("+16135550100");
    expect(normalizePhone("+1 613 555 0100")).toBe("+16135550100");
  });

  it("keeps an explicit international number", () => {
    expect(normalizePhone("+442071838750")).toBe("+442071838750");
  });

  it("rejects numbers that are not usable", () => {
    for (const input of ["", "   ", "555 0100", "abcdefghij", "+0123456789", "12345678901234567"]) {
      expect(normalizePhone(input)).toBeNull();
    }
  });
});

describe("the phone step", () => {
  it("normalizes the number it will text", () => {
    const result = phoneStepSchema.safeParse({ phone: "(613) 555-0100" });
    expect(result.success && result.data.phone).toBe("+16135550100");
  });

  it("explains a number that could not receive a text", () => {
    const result = phoneStepSchema.safeParse({ phone: "555" });
    expect(result.success).toBe(false);
    expect(result.success ? {} : toFieldErrors(result.error).phone?.[0]).toMatch(
      /valid mobile number/i,
    );
  });

  it("asks for nothing but the number, so there is no password to leak or forget", () => {
    const result = phoneStepSchema.safeParse({ phone: "6135550100", password: "riverstone42" });
    expect(result.success && Object.keys(result.data)).toEqual(["phone"]);
  });
});

describe("the code step", () => {
  it("accepts a six digit code", () => {
    expect(codeStepSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(codeStepSchema.safeParse({ code: " 123456 " }).success).toBe(true);
  });

  it("rejects anything that is not six digits", () => {
    for (const code of ["12345", "1234567", "12a456", ""]) {
      const result = codeStepSchema.safeParse({ code });
      expect(result.success).toBe(false);
      expect(result.success ? {} : toFieldErrors(result.error).code?.[0]).toMatch(/6-digit code/i);
    }
  });
});

describe("masking the number on screen", () => {
  it("shows only the last four digits", () => {
    expect(maskPhone("+16135550100")).toBe("••• ••• 0100");
    expect(maskPhone("+16135550100")).not.toContain("613555");
  });

  it("shows only the domain of an email", () => {
    expect(maskEmail("ada.lovelace@example.com")).toBe("•••@example.com");
    expect(maskEmail("ada.lovelace@example.com")).not.toContain("ada");
  });
});

describe("the identifier field: one input, either channel", () => {
  it("treats anything with an @ as an email, lowercased", () => {
    expect(parseIdentifier("Ada@Example.COM")).toEqual({
      channel: "email",
      value: "ada@example.com",
    });
  });

  it("treats anything without an @ as a phone number", () => {
    expect(parseIdentifier("613 555 0100")).toEqual({ channel: "phone", value: "+16135550100" });
  });

  it("rejects what is neither", () => {
    for (const input of ["", "   ", "555", "not-an-email@x", "@nowhere.com", "+01234"]) {
      expect(parseIdentifier(input)).toBeNull();
    }
  });

  it("explains both options in one message", () => {
    const result = identifierStepSchema.safeParse({ identifier: "555" });
    expect(result.success).toBe(false);
    expect(result.success ? {} : toFieldErrors(result.error).identifier?.[0]).toMatch(
      /valid email address or mobile number/i,
    );
  });

  it("carries the channel through the schema", () => {
    const email = identifierStepSchema.safeParse({ identifier: "patient@example.com" });
    expect(email.success && email.data.identifier).toEqual({
      channel: "email",
      value: "patient@example.com",
    });

    const phone = identifierStepSchema.safeParse({ identifier: "(613) 555-0100" });
    expect(phone.success && phone.data.identifier).toEqual({
      channel: "phone",
      value: "+16135550100",
    });
  });
});

describe("post sign-in destination", () => {
  it("keeps a same-site path", () => {
    expect(safeRedirectPath("/activity")).toBe("/activity");
  });

  it("refuses to send a patient to another site", () => {
    for (const hostile of [
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "",
      null,
      undefined,
    ]) {
      expect(safeRedirectPath(hostile)).toBe("/chat");
    }
  });
});
