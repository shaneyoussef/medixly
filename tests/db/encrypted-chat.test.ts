import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let otherOrgId: string;
let patientA: string;
let patientB: string;
let pharmacist: string;
let otherPharmacist: string;
let outsider: string;
let configAdmin: string;

const PATIENT_KEY = "a".repeat(64);
const PHARMACY_KEY = "b".repeat(64);
const OTHER_KEY = "c".repeat(64);
const CLIENT_ID = "11111111-1111-4111-8111-111111111111";

function envelope(to: string, ct = "ciphertext01"): string {
  return JSON.stringify({
    v: 1,
    alg: "X25519-HKDF-SHA256-AES-256-GCM",
    nonce: "noncevalue1",
    ct,
    to,
  });
}

beforeAll(async () => {
  ctx = await createTestDb();
  const { db } = ctx;

  const org = await db.query<{ id: string }>(
    `insert into public.organization (name) values ('Old Park Pharmacy') returning id`,
  );
  orgId = org.rows[0].id;

  patientA = await createAuthUser(db, { phone: "+16135550110" });
  patientB = await createAuthUser(db, { phone: "+16135550111" });
  pharmacist = await createAuthUser(db, { email: "sara-chat@example.test" });
  otherPharmacist = await createAuthUser(db, { email: "elsewhere-chat@example.test" });
  outsider = await createAuthUser(db, { email: "outsider-chat@example.test" });
  configAdmin = await createAuthUser(db, { email: "config-chat@example.test" });

  const other = await db.query<{ id: string }>(
    `insert into public.organization (name) values ('Other Pharmacy') returning id`,
  );
  otherOrgId = other.rows[0].id;

  await db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo'),
           ('${configAdmin}', '${orgId}', 'config_admin', 'Config Demo'),
           ('${otherPharmacist}', '${otherOrgId}', 'pharmacist', 'Elsewhere Demo');
  `);
});

afterAll(async () => {
  await ctx.close();
});

async function publish(userId: string, publicKey: string): Promise<void> {
  await ctx.asUser(userId, () =>
    ctx.db.query(`select public.publish_device_public_key($1)`, [publicKey]),
  );
}

async function conversationFor(patientId: string): Promise<string> {
  const rows = await ctx.asUser(patientId, () =>
    ctx.db.query<{ ensure_chat_conversation: string }>(`select public.ensure_chat_conversation()`),
  );
  return rows.rows[0].ensure_chat_conversation;
}

describe("encrypted chat access", () => {
  it("has no column a plaintext message could be written into", async () => {
    const rows = await ctx.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'chat_message'`,
    );
    const names = rows.rows.map((row) => row.column_name);
    expect(names).toContain("envelope");
    expect(names).not.toContain("plaintext");
    expect(names).not.toContain("body");
    expect(names).not.toContain("text");
  });

  it("stores an envelope the pharmacy can see and another patient cannot", async () => {
    await publish(patientA, PATIENT_KEY);
    await publish(pharmacist, PHARMACY_KEY);
    const conversationId = await conversationFor(patientA);

    await ctx.asUser(patientA, () =>
      ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
        conversationId,
        CLIENT_ID,
        envelope(PHARMACY_KEY),
        PATIENT_KEY,
      ]),
    );

    const own = await ctx.asUser(patientA, () =>
      ctx.db.query<{ envelope: string }>(`select envelope from public.chat_message`),
    );
    expect(own.rows).toHaveLength(1);
    expect(own.rows[0].envelope).not.toContain("blue inhaler");

    const pharmacy = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ envelope: string }>(`select envelope from public.chat_message`),
    );
    expect(pharmacy.rows).toHaveLength(1);

    const otherPatient = await ctx.asUser(patientB, () =>
      ctx.db.query(`select envelope from public.chat_message`),
    );
    expect(otherPatient.rows).toHaveLength(0);

    const stranger = await ctx.asUser(outsider, () =>
      ctx.db.query(`select id from public.chat_conversation`),
    );
    expect(stranger.rows).toHaveLength(0);

    const admin = await ctx.asUser(configAdmin, () =>
      ctx.db.query(`select envelope from public.chat_message`),
    );
    expect(admin.rows).toHaveLength(0);

    const elsewhere = await ctx.asUser(otherPharmacist, () =>
      ctx.db.query(`select envelope from public.chat_message`),
    );
    expect(elsewhere.rows).toHaveLength(0);
  });

  it("refuses a visitor with no session", async () => {
    await expect(
      ctx.asAnon(() => ctx.db.query(`select id from public.chat_message`)),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses a direct insert, even from the patient", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(
          `insert into public.chat_message
             (conversation_id, sender_id, sender_public_key, client_message_id, envelope)
           select id, $1, $2, gen_random_uuid(), $3 from public.chat_conversation limit 1`,
          [patientA, PATIENT_KEY, envelope(PHARMACY_KEY, "ciphertext02")],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses an envelope that carries plaintext", async () => {
    const conversationId = await conversationFor(patientA);
    const bad = JSON.stringify({
      v: 1,
      alg: "X25519-HKDF-SHA256-AES-256-GCM",
      nonce: "noncevalue1",
      ct: "ciphertext01",
      to: PHARMACY_KEY,
      plaintext: "blue inhaler",
    });

    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
          conversationId,
          "22222222-2222-4222-8222-222222222222",
          bad,
          PATIENT_KEY,
        ]),
      ),
    ).rejects.toThrow(/plaintext/i);
  });

  it("refuses a message addressed to someone outside the pharmacy", async () => {
    const conversationId = await conversationFor(patientA);
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
          conversationId,
          "33333333-3333-4333-8333-333333333333",
          envelope(OTHER_KEY),
          PATIENT_KEY,
        ]),
      ),
    ).rejects.toThrow(/unknown recipient/i);
  });

  it("treats a retried post of the same envelope as the original message", async () => {
    const conversationId = await conversationFor(patientA);
    const sealed = envelope(PHARMACY_KEY, "ciphertext03");
    const clientId = "44444444-4444-4444-8444-444444444444";

    await ctx.asUser(patientA, () =>
      ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
        conversationId,
        clientId,
        sealed,
        PATIENT_KEY,
      ]),
    );
    await ctx.asUser(patientA, () =>
      ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
        conversationId,
        clientId,
        sealed,
        PATIENT_KEY,
      ]),
    );

    const rows = await ctx.db.query<{ count: string }>(
      `select count(*)::text as count from public.chat_message where client_message_id = $1`,
      [clientId],
    );
    expect(rows.rows[0].count).toBe("1");

    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
          conversationId,
          clientId,
          envelope(PHARMACY_KEY, "ciphertext04"),
          PATIENT_KEY,
        ]),
      ),
    ).rejects.toThrow(/duplicate message/i);
  });

  it("labels a pharmacy reply with the pharmacist's name and keeps history append-only", async () => {
    const conversationId = await conversationFor(patientA);
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.post_sealed_message($1, $2, $3, $4)`, [
        conversationId,
        "55555555-5555-4555-8555-555555555555",
        envelope(PATIENT_KEY, "ciphertext05"),
        PHARMACY_KEY,
      ]),
    );

    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ author_label: string | null }>(
        `select author_label from public.chat_message where sender_id = $1`,
        [pharmacist],
      ),
    );
    expect(rows.rows[0].author_label).toBe("Sara Demo");

    await expect(
      ctx.db.query(`update public.chat_message set envelope = envelope`),
    ).rejects.toThrow(/append-only/i);
    await expect(ctx.db.query(`delete from public.chat_message`)).rejects.toThrow(/append-only/i);
  });

  it("will not replace a chat key from a second device", async () => {
    await expect(publish(patientA, OTHER_KEY)).rejects.toThrow(/another device/i);
    await expect(publish(patientA, PATIENT_KEY)).resolves.toBeUndefined();
  });

  it("hides another person's public key from a direct read", async () => {
    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ user_id: string }>(`select user_id from public.device_public_key`),
    );
    expect(rows.rows.map((row) => row.user_id)).toEqual([patientA]);
  });

  it("gives the patient only their pharmacy's public key", async () => {
    const conversationId = await conversationFor(patientA);
    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ public_key: string; display_name: string }>(
        `select public_key, display_name from public.chat_recipient_keys($1)`,
        [conversationId],
      ),
    );
    expect(rows.rows).toEqual([{ public_key: PHARMACY_KEY, display_name: "Sara Demo" }]);

    await expect(
      ctx.asUser(outsider, () =>
        ctx.db.query(`select * from public.chat_recipient_keys($1)`, [conversationId]),
      ),
    ).rejects.toThrow(/conversation not found/i);
  });
});
