import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RecoveryCodeSetup } from "@/components/staff/RecoveryCodeSetup";
import { generateDeviceKeyPair } from "@/lib/crypto/e2e";

describe("RecoveryCodeSetup", () => {
  it("only continues once the pharmacist types the last five characters back", async () => {
    const user = userEvent.setup();
    render(<RecoveryCodeSetup userId="u1" deviceKey={await generateDeviceKeyPair()} onDone={() => {}} />);
    const code = screen.getByTestId("recovery-code").textContent ?? "";
    expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/);
    const save = screen.getByTestId("recovery-save");
    expect(save).toBeDisabled();

    await user.type(screen.getByTestId("recovery-confirm"), "ZZZZZ");
    expect(save).toBeDisabled();

    await user.clear(screen.getByTestId("recovery-confirm"));
    await user.type(screen.getByTestId("recovery-confirm"), code.slice(-5).toLowerCase());
    expect(save).toBeEnabled();
  });
});
