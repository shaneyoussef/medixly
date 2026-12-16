import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let pharmacist: string;
let patient: string;
let otherPatient: string;

const OFFER = "v=0 offer ".padEnd(40, "x");
const ANSWER = "v=0 answer ".padEnd(40, "y");

async function as<T = unknown>(userId: string, sql: string, params: unknown[] = []): Promise<T> {
  const result = await ctx.asUser(userId, () => ctx.db.query<{ r: T }>(sql, params));
  return result.rows[0]?.r as T;
}

async function call(id: string) {
  const rows = await ctx.db.query<{ status: string; offer: string | null; answer: string | null; pharmacist_name: string | null; ended_by: string | null }>(
    `select status, offer, answer, pharmacist_name, ended_by from public.video_call where id = $1`,
    [id],
  );
  return rows.rows[0];
}

beforeAll(async () => {
  ctx = await createTestDb();
  const org = await ctx.db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  orgId = org.rows[0].id;
  pharmacist = await createAuthUser(ctx.db, { email: "sara-video@example.test" });
  patient = await createAuthUser(ctx.db, { phone: "+16135550160" });
  otherPatient = await createAuthUser(ctx.db, { phone: "+16135550161" });
  await ctx.db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo R.Ph');
  `);
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.db.exec(`delete from public.video_call`);
});

describe("video calls", () => {
  it("rings, connects and ends, then forgets the connection details", async () => {
    const id = await as<string>(patient, `select public.video_request('now') as r`);
    expect((await call(id)).status).toBe("requested");

    await as(pharmacist, `select public.video_ring($1, $2) as r`, [id, OFFER]);
    expect(await call(id)).toMatchObject({ status: "ringing", offer: OFFER, pharmacist_name: "Sara Demo R.Ph" });

    await as(patient, `select public.video_answer($1, $2) as r`, [id, ANSWER]);
    expect(await call(id)).toMatchObject({ status: "live", answer: ANSWER });

    expect(await as<string>(pharmacist, `select public.video_end($1) as r`, [id])).toBe("ended");
    expect(await call(id)).toMatchObject({ status: "ended", offer: null, answer: null, ended_by: "pharmacist" });
  });

  it("allows one open request per patient, and a preferred time when asked", async () => {
    await expect(as(patient, `select public.video_request('time', '') as r`)).rejects.toThrow(/write the time/i);
    const id = await as<string>(patient, `select public.video_request('time', 'after 3 PM') as r`);
    await expect(as(patient, `select public.video_request('now') as r`)).rejects.toThrow(/already asked/i);
    expect(await as<string>(patient, `select public.video_end($1) as r`, [id])).toBe("cancelled");
    await expect(as(patient, `select public.video_request('today') as r`)).resolves.toBeTruthy();
  });

  it("keeps the request open when the patient says Not now, so the pharmacist can call again", async () => {
    const id = await as<string>(patient, `select public.video_request('now') as r`);
    await as(pharmacist, `select public.video_ring($1, $2) as r`, [id, OFFER]);
    expect(await as<string>(patient, `select public.video_end($1, 'not-now') as r`, [id])).toBe("missed");
    expect((await call(id)).offer).toBeNull();
    await as(pharmacist, `select public.video_ring($1, $2) as r`, [id, OFFER]);
    expect((await call(id)).status).toBe("ringing");
  });

  it("lets only the patient answer and only pharmacy staff ring", async () => {
    const id = await as<string>(patient, `select public.video_request('now') as r`);
    await expect(as(otherPatient, `select public.video_ring($1, $2) as r`, [id, OFFER])).rejects.toThrow(/not found/i);
    await as(pharmacist, `select public.video_ring($1, $2) as r`, [id, OFFER]);
    await expect(as(otherPatient, `select public.video_answer($1, $2) as r`, [id, ANSWER])).rejects.toThrow(/not found/i);
    await expect(as(otherPatient, `select public.video_end($1) as r`, [id])).rejects.toThrow(/not found/i);

    const theirs = await ctx.asUser(otherPatient, () => ctx.db.query(`select id from public.video_call`));
    expect(theirs.rows).toHaveLength(0);
    const staff = await ctx.asUser(pharmacist, () => ctx.db.query(`select id from public.video_call`));
    expect(staff.rows).toHaveLength(1);
    await expect(ctx.asAnon(() => ctx.db.query(`select 1 from public.video_call`))).rejects.toThrow(/permission denied/i);
    await expect(ctx.asUser(patient, () => ctx.db.query(`update public.video_call set status = 'live'`))).rejects.toThrow(/permission denied/i);
  });

  it("treats a ring nobody answers as missed, and an old request as expired", async () => {
    const id = await as<string>(patient, `select public.video_request('now') as r`);
    await as(pharmacist, `select public.video_ring($1, $2) as r`, [id, OFFER]);
    await ctx.db.query(`update public.video_call set ringing_at = now() - interval '2 minutes' where id = $1`, [id]);
    await ctx.db.query(`select public.video_tick()`);
    expect(await call(id)).toMatchObject({ status: "missed", offer: null });
    await ctx.db.query(`update public.video_call set requested_at = now() - interval '25 hours' where id = $1`, [id]);
    await ctx.db.query(`select public.video_tick()`);
    expect((await call(id)).status).toBe("expired");
    await expect(ctx.asUser(patient, () => ctx.db.query(`select public.video_tick()`))).rejects.toThrow(/permission denied/i);
  });
});
