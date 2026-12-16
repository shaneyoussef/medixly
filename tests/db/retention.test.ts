import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let patient: string;
let heldPatient: string;
let pharmacist: string;
let technician: string;
let outsider: string;

const KEY = (c: string) => c.repeat(64);

function envelope(to: string): string {
  return JSON.stringify({ v: 1, alg: "X25519-HKDF-SHA256-AES-256-GCM", nonce: "noncevalue1", ct: "ciphertext01", to });
}

async function conversationFor(patientId: string): Promise<string> {
  const r = await ctx.asUser(patientId, () =>
    ctx.db.query<{ ensure_chat_conversation: string }>(`select public.ensure_chat_conversation()`),
  );
  return r.rows[0].ensure_chat_conversation;
}

/** Inserted directly as the database owner so the age can be set. */
async function message(conversationId: string, sender: string, senderKey: string, daysAgo: number): Promise<void> {
  await ctx.db.query(
    `insert into public.chat_message (conversation_id, sender_id, sender_public_key, client_message_id, envelope, created_at)
     values ($1, $2, $3, gen_random_uuid(), $4, now() - make_interval(days => $5))`,
    [conversationId, sender, senderKey, envelope(KEY("b")), daysAgo],
  );
}

async function request(patientId: string, status: string, daysAgo: number): Promise<string> {
  const r = await ctx.db.query<{ id: string }>(
    `insert into public.service_request (organization_id, patient_id, service_id, status, reference, idempotency_key, updated_at)
     values ($1, $2, 'REFILL', $3, 'MX-' || substr(md5(random()::text), 1, 5), gen_random_uuid()::text,
             now() - make_interval(days => $4))
     returning id`,
    [orgId, patientId, status, daysAgo],
  );
  await ctx.db.query(
    `insert into public.request_event (request_id, from_status, to_status, actor_kind) values ($1, null, 'SUBMITTED', 'patient')`,
    [r.rows[0].id],
  );
  return r.rows[0].id;
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const r = await ctx.db.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
  return r.rows[0].n;
}

async function purge() {
  const r = await ctx.db.query<{ purge_expired_records: unknown }>(`select public.purge_expired_records()`);
  return r.rows[0].purge_expired_records;
}

beforeAll(async () => {
  ctx = await createTestDb();
  const org = await ctx.db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  orgId = org.rows[0].id;
  patient = await createAuthUser(ctx.db, { phone: "+16135550130" });
  heldPatient = await createAuthUser(ctx.db, { phone: "+16135550131" });
  pharmacist = await createAuthUser(ctx.db, { email: "sara-retention@example.test" });
  technician = await createAuthUser(ctx.db, { email: "tech-retention@example.test" });
  outsider = await createAuthUser(ctx.db, { email: "outsider-retention@example.test" });
  await ctx.db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo'),
           ('${technician}', '${orgId}', 'technician', 'Tech Demo');
  `);
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.db.exec(`set medixly.retention_purge = 'on';
    delete from public.chat_message; delete from public.service_request;
    set medixly.retention_purge = 'off';
    update public.records_hold set released_at = now(), released_by = '${pharmacist}' where released_at is null;
    delete from public.retention_policy;`);
});

describe("retention", () => {
  it("deletes chat older than the policy and keeps the rest", async () => {
    const conversation = await conversationFor(patient);
    await message(conversation, patient, KEY("a"), 400);
    await message(conversation, patient, KEY("a"), 10);
    await purge();
    expect(await count(`select 1 from public.chat_message`)).toBe(1);
  });

  it("deletes closed requests past the policy with their history, never open ones", async () => {
    await request(patient, "COMPLETED", 400);
    const open = await request(patient, "IN_PROGRESS", 400);
    const recent = await request(patient, "COMPLETED", 20);
    await purge();
    const left = await ctx.db.query<{ id: string }>(`select id from public.service_request order by id`);
    expect(left.rows.map((r) => r.id).sort()).toEqual([open, recent].sort());
    expect(await count(`select 1 from public.request_event`)).toBe(2);
  });

  it("follows the pharmacy's own policy", async () => {
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.set_retention_policy(90, 90, 30)`));
    const conversation = await conversationFor(patient);
    await message(conversation, patient, KEY("a"), 120);
    await purge();
    expect(await count(`select 1 from public.chat_message`)).toBe(0);
  });

  it("deletes nothing of a patient under an active hold, and resumes once it is released", async () => {
    const conversation = await conversationFor(heldPatient);
    await message(conversation, heldPatient, KEY("d"), 400);
    await request(heldPatient, "COMPLETED", 400);
    const hold = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ place_records_hold: string }>(`select public.place_records_hold($1, 'Access request received')`, [
        heldPatient,
      ]),
    );
    await purge();
    expect(await count(`select 1 from public.chat_message`)).toBe(1);
    expect(await count(`select 1 from public.service_request`)).toBe(1);

    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.release_records_hold($1)`, [hold.rows[0].place_records_hold]),
    );
    await purge();
    expect(await count(`select 1 from public.chat_message`)).toBe(0);
    expect(await count(`select 1 from public.service_request`)).toBe(0);
    // Released, not erased: the hold stays on file.
    expect(await count(`select 1 from public.records_hold where released_at is not null`)).toBeGreaterThan(0);
  });

  it("removes guests who never sent anything, and keeps guests with a record", async () => {
    const empty = await createAuthUser(ctx.db, { anonymous: true });
    const active = await createAuthUser(ctx.db, { anonymous: true });
    const fresh = await createAuthUser(ctx.db, { anonymous: true });
    await ctx.db.query(`update auth.users set created_at = now() - interval '40 days' where id in ($1, $2)`, [empty, active]);
    await request(active, "SUBMITTED", 1);
    await purge();
    const left = await ctx.db.query<{ id: string }>(`select id from auth.users where id in ($1, $2, $3)`, [empty, active, fresh]);
    expect(left.rows.map((r) => r.id).sort()).toEqual([active, fresh].sort());
  });

  it("writes each run to the audit trail as counts only", async () => {
    await purge();
    const rows = await ctx.db.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_event where action = 'retention.purged' order by id desc limit 1`,
    );
    expect(Object.keys(rows.rows[0].detail).sort()).toEqual([
      "chat_messages",
      "closed_requests",
      "empty_guests",
      "vaccine_records",
      "video_calls",
    ]);
  });

  it("never lets anyone delete through the API, not even the pharmacist", async () => {
    const conversation = await conversationFor(patient);
    await message(conversation, patient, KEY("a"), 400);
    await expect(ctx.asUser(pharmacist, () => ctx.db.query(`delete from public.chat_message`))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(ctx.asUser(pharmacist, () => ctx.db.query(`select public.purge_expired_records()`))).rejects.toThrow(
      /permission denied/i,
    );
    // Outside the purge, history is still append-only even for the owner.
    await expect(ctx.db.query(`delete from public.chat_message`)).rejects.toThrow(/append-only/);
  });

  it("lets only a pharmacist change the policy, and only clinical staff place holds", async () => {
    await expect(
      ctx.asUser(technician, () => ctx.db.query(`select public.set_retention_policy(100, 100, 30)`)),
    ).rejects.toThrow(/only a pharmacist/);
    await expect(
      ctx.asUser(outsider, () => ctx.db.query(`select public.place_records_hold($1, 'Because')`, [patient])),
    ).rejects.toThrow(/patient not found/);
    await expect(
      ctx.asUser(patient, () => ctx.db.query(`select public.place_records_hold($1, 'Because')`, [patient])),
    ).rejects.toThrow(/patient not found/);
  });

  it("clears the chat from the patient's view only", async () => {
    const conversation = await conversationFor(patient);
    await message(conversation, patient, KEY("a"), 2);
    await ctx.asUser(patient, () => ctx.db.query(`select public.clear_my_chat()`));
    const own = await ctx.asUser(patient, () => ctx.db.query(`select id from public.chat_message`));
    expect(own.rows).toHaveLength(0);
    const pharmacy = await ctx.asUser(pharmacist, () => ctx.db.query(`select id from public.chat_message`));
    expect(pharmacy.rows).toHaveLength(1);
  });

  it("tells a patient their own pharmacy's periods", async () => {
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.set_retention_policy(180, 400, 30)`));
    const r = await ctx.asUser(patient, () =>
      ctx.db.query<{ chat_days: number; closed_request_days: number }>(`select * from public.patient_retention_policy()`),
    );
    expect(r.rows[0]).toEqual({ chat_days: 180, closed_request_days: 400 });
  });
});
