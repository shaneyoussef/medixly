import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Field } from "@/components/auth/Field";

afterEach(cleanup);

describe("auth field", () => {
  it("associates the label, hint and error with the input", () => {
    render(
      <Field
        name="phone"
        label="Mobile number"
        hint="Canadian numbers are fine."
        errors={["Enter a valid mobile number."]}
      />,
    );

    const input = screen.getByLabelText("Mobile number");
    expect(input).toHaveAttribute("aria-invalid", "true");

    const describedBy = input.getAttribute("aria-describedby")?.split(" ") ?? [];
    const described = describedBy.map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain("Canadian numbers are fine.");
    expect(described).toContain("Enter a valid mobile number.");
  });

  it("does not mark a clean field as invalid", () => {
    render(<Field name="phone" label="Mobile number" />);
    expect(screen.getByLabelText("Mobile number")).not.toHaveAttribute("aria-invalid");
  });

  it("offers the texted code to the phone's autofill", () => {
    render(<Field name="code" label="6-digit code" autoComplete="one-time-code" maxLength={6} />);
    const input = screen.getByLabelText("6-digit code");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
    expect(input).toHaveAttribute("maxlength", "6");
  });
});
