import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseServiceClient: vi.fn(),
}));

import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/log";

const serviceClientFactory = vi.mocked(createSupabaseServiceClient);

function fakeServiceClient(options: { insertError?: Error; throwOnInsert?: boolean } = {}) {
  const insert = options.throwOnInsert
    ? vi.fn().mockRejectedValue(new Error("connection lost"))
    : vi.fn().mockResolvedValue({ error: options.insertError ?? null });
  const maybeSingle = vi.fn().mockResolvedValue({ data: { organization_id: "org-1" } });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn((table: string) =>
    table === "patient_profile" ? { select } : { insert },
  );
  return { client: { from }, insert, maybeSingle };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("writeAuditEvent", () => {
  it("does nothing when the secret key is not configured, so local development still works", async () => {
    serviceClientFactory.mockReturnValue(null);
    await expect(
      writeAuditEvent({
        actorRole: "anonymous",
        action: "auth.sign_in_code_requested",
        subjectTable: "auth.users",
      }),
    ).resolves.toBeUndefined();
  });

  it("writes the event with the actor's organization resolved", async () => {
    const { client, insert } = fakeServiceClient();
    serviceClientFactory.mockReturnValue(client as never);

    await writeAuditEvent({
      actorUserId: "user-1",
      actorRole: "patient",
      action: "auth.sign_in_completed",
      subjectTable: "auth.users",
      subjectId: "user-1",
      detail: { channel: "sms" },
    });

    expect(insert).toHaveBeenCalledWith({
      organization_id: "org-1",
      actor_user_id: "user-1",
      actor_role: "patient",
      action: "auth.sign_in_completed",
      subject_table: "auth.users",
      subject_id: "user-1",
      detail: { channel: "sms" },
    });
  });

  it("skips the organization lookup when there is no actor yet", async () => {
    const { client, insert, maybeSingle } = fakeServiceClient();
    serviceClientFactory.mockReturnValue(client as never);

    await writeAuditEvent({
      actorRole: "anonymous",
      action: "auth.sign_in_failed",
      subjectTable: "auth.users",
      detail: { phone: "••• ••• 0100", reason: "invalid_code" },
    });

    expect(maybeSingle).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ organization_id: null, actor_user_id: null }),
    );
  });

  it("never throws, even when the write fails — a patient must not fail sign-in because telemetry did", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { client: errorClient } = fakeServiceClient({ insertError: new Error("rls") });
    serviceClientFactory.mockReturnValue(errorClient as never);
    await expect(
      writeAuditEvent({ actorRole: "system", action: "x", subjectTable: "y" }),
    ).resolves.toBeUndefined();

    const { client: throwingClient } = fakeServiceClient({ throwOnInsert: true });
    serviceClientFactory.mockReturnValue(throwingClient as never);
    await expect(
      writeAuditEvent({ actorRole: "system", action: "x", subjectTable: "y" }),
    ).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
