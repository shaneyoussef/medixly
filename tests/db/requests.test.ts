import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let patientA: string;
let patientB: string;
let pharmacist: string;
let otherPharmacist: string;
let outsider: string;

async function newRequest(patient: string, reference: string): Promise<string> {
  const rows = await ctx.db.query<{ id: string }>(
    `insert into public.service_request
       (organization_id, patient_id, service_id, reference, idempotency_key)
     values ($1, $2, 'REFILL', $3, $4) returning id`,
    [orgId, patient, reference, `key_${reference}`],
  );
  return rows.rows[0].id;
}

async function statusOf(id: string): Promise<string> {
  const rows = await ctx.db.query<{ status: string }>(
    `select status from public.service_request where id = $1`,
    [id],
  );
  return rows.rows[0].status;
}

beforeAll(async () => {
  ctx = await createTestDb();
  const { db } = ctx;

  const org = await db.query<{ id: string }>(
    `insert into public.organization (name) values ('Old Park Pharmacy') returning id`,
  );
  orgId = org.rows[0].id;

  patientA = await createAuthUser(db, { phone: "+16135550100" });
  patientB = await createAuthUser(db, { phone: "+16135550101" });
  pharmacist = await createAuthUser(db, { email: "sara@example.test" });
  otherPharmacist = await createAuthUser(db, { email: "omar@example.test" });
  outsider = await createAuthUser(db, { email: "nobody@example.test" });

  await db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo'),
           ('${otherPharmacist}', '${orgId}', 'pharmacist', 'Omar Demo');
  `);
});

afterAll(async () => {
  await ctx.close();
});

describe("who can see a request", () => {
  it("shows a patient their own request and nobody else's", async () => {
    await newRequest(patientA, "R-100");
    await newRequest(patientB, "R-101");

    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ reference: string }>(`select reference from public.service_request`),
    );
    expect(rows.rows.map((r) => r.reference)).toEqual(["R-100"]);
  });

  it("shows a pharmacist the whole queue for their pharmacy", async () => {
    const rows = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ reference: string }>(`select reference from public.service_request`),
    );
    expect(rows.rows.map((r) => r.reference).sort()).toEqual(["R-100", "R-101"]);
  });

  it("shows someone who is neither patient nor staff nothing", async () => {
    const rows = await ctx.asUser(outsider, () =>
      ctx.db.query(`select reference from public.service_request`),
    );
    expect(rows.rows).toHaveLength(0);
  });
});

describe("changing a request", () => {
  it("refuses a direct write, even from a pharmacist", async () => {
    const id = await newRequest(patientA, "R-200");
    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`update public.service_request set status = 'COMPLETED' where id = $1`, [id]),
      ),
    ).rejects.toThrow(/permission denied/i);
    expect(await statusOf(id)).toBe("SUBMITTED");
  });

  it("lets a pharmacist pick a request up, and assigns it to them", async () => {
    const id = await newRequest(patientA, "R-201");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );

    const rows = await ctx.db.query<{ status: string; assignee_id: string }>(
      `select status, assignee_id from public.service_request where id = $1`,
      [id],
    );
    expect(rows.rows[0].status).toBe("IN_PROGRESS");
    expect(rows.rows[0].assignee_id).toBe(pharmacist);
  });

  it("does not steal a request that someone already holds", async () => {
    const id = await newRequest(patientA, "R-202");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'READY')`, [id]),
    );
    await ctx.asUser(otherPharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );

    const rows = await ctx.db.query<{ assignee_id: string }>(
      `select assignee_id from public.service_request where id = $1`,
      [id],
    );
    expect(rows.rows[0].assignee_id).toBe(pharmacist);
  });

  it("rejects a transition that is not in the lifecycle", async () => {
    const id = await newRequest(patientA, "R-203");
    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`select public.transition_service_request($1, 'COMPLETED')`, [id]),
      ),
    ).rejects.toThrow(/not allowed/i);
    expect(await statusOf(id)).toBe("SUBMITTED");
  });

  it("will not complete a request that a physical step has not reached", async () => {
    const id = await newRequest(patientA, "R-204");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );
    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`select public.transition_service_request($1, 'COMPLETED')`, [id]),
      ),
    ).rejects.toThrow(/not allowed/i);
  });

  it("insists on a reason when the patient is told something, sent only as a sealed message", async () => {
    const id = await newRequest(patientA, "R-205");
    const transition = (noteId: string | null) =>
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`select public.transition_service_request($1, 'NEEDS_INFO', $2)`, [id, noteId]),
      );
    await expect(transition(null)).rejects.toThrow(/note is required/i);

    // A note id that was never sent to this patient is refused.
    const noteId = "22222222-2222-4222-8222-222222222222";
    await expect(transition(noteId)).rejects.toThrow(/secure message/i);

    // The pharmacist's device sealed and sent it into the patient's chat.
    const conversation = await ctx.db.query<{ id: string }>(
      `insert into public.chat_conversation (organization_id, patient_id) values ($1, $2)
       on conflict (organization_id, patient_id) do update set patient_id = excluded.patient_id returning id`,
      [orgId, patientA],
    );
    await ctx.db.query(
      `insert into public.chat_message (conversation_id, sender_id, sender_public_key, client_message_id, envelope)
       values ($1, $2, $3, $4, $5)`,
      [conversation.rows[0].id, pharmacist, "b".repeat(64), noteId, "v1.sealed-note-ciphertext-".padEnd(60, "x")],
    );
    await transition(noteId);
    expect(await statusOf(id)).toBe("NEEDS_INFO");
    const event = await ctx.db.query<{ note: string | null; note_message_id: string }>(
      `select note, note_message_id from public.request_event where request_id = $1 and to_status = 'NEEDS_INFO'`,
      [id],
    );
    expect(event.rows[0]).toEqual({ note: null, note_message_id: noteId });

    // Nobody can write a plain-text note any more, not even directly.
    await expect(
      ctx.db.query(
        `insert into public.request_event (request_id, from_status, to_status, actor_kind, note) values ($1, 'NEEDS_INFO', 'IN_PROGRESS', 'staff', 'plain words')`,
        [id],
      ),
    ).rejects.toThrow(/no_new_plaintext_note/);
  });

  it("lets the patient cancel before work starts, but not after", async () => {
    const early = await newRequest(patientA, "R-206");
    await ctx.asUser(patientA, () =>
      ctx.db.query(`select public.transition_service_request($1, 'CANCELLED')`, [early]),
    );
    expect(await statusOf(early)).toBe("CANCELLED");

    const started = await newRequest(patientA, "R-207");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [started]),
    );
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`select public.transition_service_request($1, 'CANCELLED')`, [started]),
      ),
    ).rejects.toThrow(/not allowed/i);
  });

  it("does not let one patient touch another patient's request", async () => {
    const id = await newRequest(patientA, "R-208");
    await expect(
      ctx.asUser(patientB, () =>
        ctx.db.query(`select public.transition_service_request($1, 'CANCELLED')`, [id]),
      ),
    ).rejects.toThrow(/not found/i);
    expect(await statusOf(id)).toBe("SUBMITTED");
  });

  it("treats a request at another pharmacy as if it did not exist", async () => {
    const otherOrg = await ctx.db.query<{ id: string }>(
      `insert into public.organization (name) values ('Elsewhere') returning id`,
    );
    const elsewherePatient = await createAuthUser(ctx.db, { phone: "+16135550199" });
    await ctx.db.query(
      `update public.patient_profile set organization_id = $1 where id = $2`,
      [otherOrg.rows[0].id, elsewherePatient],
    );
    const rows = await ctx.db.query<{ id: string }>(
      `insert into public.service_request
         (organization_id, patient_id, service_id, reference, idempotency_key)
       values ($1, $2, 'REFILL', 'R-900', 'key_900') returning id`,
      [otherOrg.rows[0].id, elsewherePatient],
    );

    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [
          rows.rows[0].id,
        ]),
      ),
    ).rejects.toThrow(/not found/i);
  });
});

describe("history", () => {
  it("records every step with who made it", async () => {
    const id = await newRequest(patientA, "R-300");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'READY')`, [id]),
    );

    const rows = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ from_status: string; to_status: string; actor_kind: string }>(
        `select from_status, to_status, actor_kind from public.request_event
          where request_id = $1 order by occurred_at, id`,
        [id],
      ),
    );
    expect(rows.rows).toEqual([
      { from_status: "SUBMITTED", to_status: "IN_PROGRESS", actor_kind: "staff" },
      { from_status: "IN_PROGRESS", to_status: "READY", actor_kind: "staff" },
    ]);
  });

  it("cannot be rewritten or deleted by anyone", async () => {
    const id = await newRequest(patientA, "R-301");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.transition_service_request($1, 'IN_PROGRESS')`, [id]),
    );

    await expect(
      ctx.db.query(`update public.request_event set note = 'rewritten' where request_id = $1`, [id]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      ctx.db.query(`delete from public.request_event where request_id = $1`, [id]),
    ).rejects.toThrow(/append-only/i);
  });
});

describe("assignment", () => {
  it("hands a request to another pharmacist at the same pharmacy", async () => {
    const id = await newRequest(patientA, "R-400");
    await ctx.asUser(pharmacist, () =>
      ctx.db.query(`select public.assign_service_request($1, $2)`, [id, otherPharmacist]),
    );
    const rows = await ctx.db.query<{ assignee_id: string }>(
      `select assignee_id from public.service_request where id = $1`,
      [id],
    );
    expect(rows.rows[0].assignee_id).toBe(otherPharmacist);
  });

  it("refuses to assign a request to somebody who does not work here", async () => {
    const id = await newRequest(patientA, "R-401");
    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`select public.assign_service_request($1, $2)`, [id, outsider]),
      ),
    ).rejects.toThrow(/not active staff/i);
  });
});

describe("submitting twice", () => {
  it("counts a retried submission as one request", async () => {
    await ctx.db.query(
      `insert into public.service_request
         (organization_id, patient_id, service_id, reference, idempotency_key)
       values ($1, $2, 'REFILL', 'R-500', 'same-key')`,
      [orgId, patientA],
    );
    await expect(
      ctx.db.query(
        `insert into public.service_request
           (organization_id, patient_id, service_id, reference, idempotency_key)
         values ($1, $2, 'REFILL', 'R-501', 'same-key')`,
        [orgId, patientA],
      ),
    ).rejects.toThrow(/duplicate key|unique/i);
  });
});
