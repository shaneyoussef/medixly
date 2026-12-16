import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let patientA: string;
let patientB: string;
let guest: string;
let pharmacist: string;
let outsider: string;

const PATIENT_A_KEY = "a".repeat(64);
const PATIENT_B_KEY = "d".repeat(64);
const GUEST_KEY = "e".repeat(64);
const PHARMACY_KEY = "b".repeat(64);
const STRANGER_KEY = "c".repeat(64);

function envelope(to: string, ct = "ciphertext01"): string {
  return JSON.stringify({ v: 1, alg: "X25519-HKDF-SHA256-AES-256-GCM", nonce: "noncevalue1", ct, to });
}

async function publish(userId: string, key: string): Promise<void> {
  await ctx.asUser(userId, () => ctx.db.query(`select public.publish_device_public_key($1)`, [key]));
}

async function submit(
  userId: string,
  args: { service?: string; key?: string; envelope?: string; sender: string },
): Promise<{ id: string; reference: string }> {
  const result = await ctx.asUser(userId, () =>
    ctx.db.query<{ id: string; reference: string }>(
      `select * from public.submit_service_request($1, $2, $3, $4)`,
      [args.service ?? "REFILL", args.key ?? crypto.randomUUID(), args.envelope ?? envelope(PHARMACY_KEY), args.sender],
    ),
  );
  return result.rows[0];
}

beforeAll(async () => {
  ctx = await createTestDb();
  const { db } = ctx;
  const org = await db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  orgId = org.rows[0].id;

  patientA = await createAuthUser(db, { phone: "+16135550120" });
  patientB = await createAuthUser(db, { phone: "+16135550121" });
  guest = await createAuthUser(db, { anonymous: true });
  pharmacist = await createAuthUser(db, { email: "sara-requests@example.test" });
  outsider = await createAuthUser(db, { email: "outsider-requests@example.test" });

  await db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo');
  `);

  await publish(patientA, PATIENT_A_KEY);
  await publish(patientB, PATIENT_B_KEY);
  await publish(guest, GUEST_KEY);
});

afterAll(async () => {
  await ctx.close();
});

describe("sealed service requests", () => {
  it("has no column a request's details could be written into in the clear", async () => {
    const rows = await ctx.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'service_request'`,
    );
    const names = rows.rows.map((row) => row.column_name);
    expect(names).toContain("sealed_details");
    for (const forbidden of ["details", "summary", "payload", "notes", "medications"]) {
      expect(names).not.toContain(forbidden);
    }
  });

  it("refuses to submit before the pharmacy has a published key", async () => {
    await expect(submit(patientA, { sender: PATIENT_A_KEY })).rejects.toThrow(/unknown recipient/);
    const none = await ctx.asUser(patientA, () => ctx.db.query(`select * from public.request_recipient_key()`));
    expect(none.rows).toHaveLength(0);
  });

  it("hands a patient the pharmacy key, and nothing else", async () => {
    await publish(pharmacist, PHARMACY_KEY);
    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ user_id: string; public_key: string; display_name: string }>(
        `select * from public.request_recipient_key()`,
      ),
    );
    expect(rows.rows).toEqual([{ user_id: pharmacist, public_key: PHARMACY_KEY, display_name: "Sara Demo" }]);
  });

  it("creates one request with a readable reference, a history entry, and only the sealed envelope", async () => {
    const created = await submit(patientA, { sender: PATIENT_A_KEY });
    expect(created.reference).toMatch(/^MX-[A-HJ-NP-Z2-9]{5}$/);

    const row = await ctx.asUser(patientA, () =>
      ctx.db.query<{ status: string; service_id: string; sealed_details: string }>(
        `select status, service_id, sealed_details from public.service_request where id = $1`,
        [created.id],
      ),
    );
    expect(row.rows[0]).toMatchObject({ status: "SUBMITTED", service_id: "REFILL" });
    expect(JSON.parse(row.rows[0].sealed_details).to).toBe(PHARMACY_KEY);

    const history = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ to_status: string; actor_kind: string }>(
        `select to_status, actor_kind from public.request_event where request_id = $1`,
        [created.id],
      ),
    );
    expect(history.rows).toEqual([{ to_status: "SUBMITTED", actor_kind: "patient" }]);
  });

  it("lets a guest submit, and the pharmacy see it", async () => {
    const created = await submit(guest, { service: "TRANSFER", sender: GUEST_KEY });
    const seen = await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select id from public.service_request where id = $1`, [created.id]),
    );
    expect(seen.rows).toHaveLength(1);
  });

  it("keeps each patient's requests from every other patient and from outsiders", async () => {
    const own = await submit(patientB, { service: "MINOR_AILMENT", sender: PATIENT_B_KEY });
    const other = await ctx.asUser(patientA, () =>
      ctx.db.query(`select id from public.service_request where id = $1`, [own.id]),
    );
    expect(other.rows).toHaveLength(0);
    const stranger = await ctx.asUser(outsider, () => ctx.db.query(`select id from public.service_request`));
    expect(stranger.rows).toHaveLength(0);
    await expect(ctx.asAnon(() => ctx.db.query(`select id from public.service_request`))).rejects.toThrow(
      /permission denied/i,
    );
  });

  it("returns the original request for a retry and refuses a changed one", async () => {
    const key = crypto.randomUUID();
    const first = await submit(patientA, { key, sender: PATIENT_A_KEY });
    const again = await submit(patientA, { key, sender: PATIENT_A_KEY });
    expect(again).toEqual(first);
    await expect(
      submit(patientA, { key, sender: PATIENT_A_KEY, envelope: envelope(PHARMACY_KEY, "different01") }),
    ).rejects.toThrow(/duplicate submission/);
  });

  it("refuses an envelope addressed to anyone but the pharmacy, or carrying plaintext", async () => {
    await expect(submit(patientA, { sender: PATIENT_A_KEY, envelope: envelope(STRANGER_KEY) })).rejects.toThrow(
      /unknown recipient/,
    );
    const leaky = JSON.stringify({ ...JSON.parse(envelope(PHARMACY_KEY)), text: "blue inhaler" });
    await expect(submit(patientA, { sender: PATIENT_A_KEY, envelope: leaky })).rejects.toThrow(/plaintext/);
  });

  it("refuses someone else's sender key and services with no finished card", async () => {
    await expect(submit(patientA, { sender: PATIENT_B_KEY })).rejects.toThrow(/unknown sender key/);
    await expect(submit(patientA, { service: "VIDEO_CALL", sender: PATIENT_A_KEY })).rejects.toThrow(
      /cannot be submitted/,
    );
  });

  it("refuses a visitor with no session", async () => {
    await expect(
      ctx.asAnon(() =>
        ctx.db.query(`select * from public.submit_service_request('REFILL', 'abcdefgh1', $1, $2)`, [
          envelope(PHARMACY_KEY),
          PATIENT_A_KEY,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("still refuses a direct insert, even from the patient", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(
          `insert into public.service_request (organization_id, patient_id, service_id, reference, idempotency_key)
           values ($1, $2, 'REFILL', 'MX-HACK1', 'direct-insert')`,
          [orgId, patientA],
        ),
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
  });
});
