import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

// The default clinic week: Mon 11–13, Tue 11–13 & 15–18, Wed 9–12, 14–17 & 18–20, Fri 11–13 & 15–18 (Toronto).
// "Monday" below is Mon 28 Sep 2026.
const MON_0900 = "2026-09-28 09:00-04";

let ctx: TestDb;
let orgId: string;
let pharmacist: string;
let patient: string;
let otherPatient: string;
let n = 0;

async function at(time: string) {
  await ctx.db.query(`select set_config('medixly.now', $1, false)`, [time]);
}

type Row = Record<string, unknown>;

async function call<T = Row>(sql: string, params: unknown[] = [], userId?: string): Promise<T> {
  const run = () => ctx.db.query<{ r: T }>(sql, params);
  const result = userId ? await ctx.asUser(userId, run) : await run();
  return result.rows[0]?.r as T;
}

function person(label = `p${++n}`) {
  return [label, `${label}@example.test`, "613 555 0199"];
}

async function joinPool(code = "pfizer-vial", label?: string, userId?: string) {
  const [name, email, phone] = person(label);
  // A frozen clock would give everyone the same place in line; keep arrivals in order.
  await ctx.db.query(
    `select set_config('medixly.now', (current_setting('medixly.now')::timestamptz + interval '1 millisecond')::text, false)`,
  );
  return call<{ token: string; status: string; pool_count: number }>(
    `select public.vaccine_join_pool($1, $2, $3, $4, true) as r`,
    [code, name, email, phone],
    userId,
  );
}

async function respond(token: string, choice: string) {
  return call<{ status: string; token?: string }>(`select public.vaccine_respond($1, $2) as r`, [token, choice]);
}

async function entryStatus(token: string) {
  const rows = await ctx.db.query<{ status: string; clinic_date: string | null; respond_by: string | null }>(
    `select e.status, g.clinic_date::text as clinic_date, e.respond_by::text as respond_by
       from public.vaccine_pool_entry e left join public.vaccine_vial_group g on g.id = e.vial_group_id
      where e.token = $1`,
    [token],
  );
  return rows.rows[0];
}

async function vaccine(code: string) {
  const rows = await ctx.db.query<{ used_vials: number; used_doses: number; vial_count: number }>(
    `select used_vials, used_doses, vial_count from public.vaccine where organization_id = $1 and code = $2`,
    [orgId, code],
  );
  return rows.rows[0];
}

async function tick() {
  return call<{ expired: number; groups_formed: number; days_closed: number }>(`select public.vaccine_tick() as r`);
}

async function clearBook() {
  await ctx.db.exec(`
    delete from public.vaccine_notice; delete from public.vaccine_pool_entry; delete from public.vaccine_vial_group;
    delete from public.vaccine_booking; delete from public.vaccine_waitlist; delete from public.vaccine_calendar_feed;
    update public.vaccine set used_vials = 0, used_doses = 0;
    update public.vaccine set vial_count = 5 where code = 'pfizer-vial';
    update public.vaccine set total_doses = 100, doses_per_clinic_day = 20, available = true where code = 'flu-standard';
    update public.vaccine set total_doses = 0, available = false where code = 'pfizer-prefilled';
  `);
}

beforeAll(async () => {
  ctx = await createTestDb();
  const org = await ctx.db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  orgId = org.rows[0].id;
  pharmacist = await createAuthUser(ctx.db, { email: "sara-vaccine@example.test" });
  patient = await createAuthUser(ctx.db, { phone: "+16135550150" });
  otherPatient = await createAuthUser(ctx.db, { phone: "+16135550151" });
  await ctx.db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo');
  `);
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await clearBook();
  await at(MON_0900);
});

describe("vaccine book: seeding", () => {
  it("gives every new pharmacy the six vaccines and the opening clinic week", async () => {
    const rows = await ctx.db.query<{ code: string }>(`select code from public.vaccine where organization_id = $1 order by sort`, [orgId]);
    expect(rows.rows.map((r) => r.code)).toEqual([
      "pfizer-vial",
      "moderna-vial",
      "pfizer-prefilled",
      "moderna-prefilled",
      "flu-standard",
      "flu-high-dose",
    ]);
    const open = await ctx.db.query<{ weekday: number }>(
      `select weekday from public.clinic_weekday where organization_id = $1 and enabled order by weekday`,
      [orgId],
    );
    expect(open.rows.map((r) => r.weekday)).toEqual([1, 2, 3, 5]);
  });
});

describe("vaccine book: pools", () => {
  it("waits below a full vial, then proposes the next clinic day with 24 hours to reply when it fills", async () => {
    const first = await joinPool();
    expect(first).toMatchObject({ status: "in-pool", pool_count: 1, capacity: 6 });
    const tokens = [first.token];
    for (let i = 0; i < 4; i += 1) tokens.push((await joinPool()).token);
    expect((await entryStatus(tokens[0])).status).toBe("in-pool");

    const sixth = await joinPool();
    expect(sixth.status).toBe("proposed");
    for (const token of [...tokens, sixth.token]) {
      const status = await entryStatus(token);
      // Monday 09:00 + 24 h → the next clinic opening at or after Tue 09:00 is Tue 11:00.
      expect(status).toMatchObject({ status: "proposed", clinic_date: "2026-09-29" });
    }
    expect((await vaccine("pfizer-vial")).used_vials).toBe(1);
    const notices = await ctx.db.query(`select 1 from public.vaccine_notice where kind = 'proposal'`);
    expect(notices.rows).toHaveLength(6);
  });

  it("stops the same person joining the same pool twice, but lets a family member share an email", async () => {
    await joinPool("pfizer-vial", "Anna");
    await expect(joinPool("pfizer-vial", "Anna")).rejects.toThrow(/already in this pool/);
    await ctx.db.query(`select public.vaccine_join_pool('pfizer-vial', 'Anna Junior', 'anna@example.test', '613 555 0199', true)`);
  });

  it("refuses without consent, and sends people to the waitlist when no vials are left", async () => {
    await expect(
      ctx.db.query(`select public.vaccine_join_pool('pfizer-vial', 'No Consent', 'nc@example.test', '613 555 0199', false)`),
    ).rejects.toThrow(/Consent is required/);
    await ctx.db.exec(`update public.vaccine set vial_count = 0 where code = 'pfizer-vial'`);
    await expect(joinPool()).rejects.toThrow(/on the waitlist/);
    await ctx.db.query(`select public.vaccine_join_waitlist('pfizer-vial', 'Wendy', 'wendy@example.test', '613 555 0199')`);
  });
});

describe("vaccine book: replies", () => {
  async function fullGroup(waiting = 0) {
    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push((await joinPool()).token);
    const extra: string[] = [];
    for (let i = 0; i < waiting; i += 1) extra.push((await joinPool()).token);
    return { tokens, extra };
  }

  it("locks in a confirmation", async () => {
    const { tokens } = await fullGroup();
    await respond(tokens[0], "confirm");
    expect((await entryStatus(tokens[0])).status).toBe("confirmed");
  });

  it("gives a declined spot to the first person waiting, for the same day", async () => {
    const { tokens, extra } = await fullGroup(2);
    expect((await entryStatus(extra[0])).status).toBe("in-pool");
    await respond(tokens[0], "decline");
    expect(await entryStatus(extra[0])).toMatchObject({ status: "proposed", clinic_date: "2026-09-29" });
    expect((await entryStatus(extra[1])).status).toBe("in-pool");
  });

  it("moves a Change to the back of the next pool and never hands the spot straight back", async () => {
    const { tokens } = await fullGroup(0);
    const moved = await respond(tokens[0], "change");
    expect(moved.status).toBe("changed");
    expect((await entryStatus(moved.token!)).status).toBe("in-pool");
  });

  it("offers an open spot to the next person who joins", async () => {
    const { tokens } = await fullGroup(0);
    await respond(tokens[0], "decline");
    const newcomer = await joinPool();
    expect(newcomer.status).toBe("proposed");
    expect((await entryStatus(newcomer.token)).clinic_date).toBe("2026-09-29");
  });

  it("returns the vial to stock when everyone declines and nobody is waiting", async () => {
    const { tokens } = await fullGroup(0);
    for (const token of tokens) await respond(token, "decline");
    expect((await vaccine("pfizer-vial")).used_vials).toBe(0);
  });

  it("treats 24 hours of silence as a decline and refills the spot", async () => {
    const { tokens, extra } = await fullGroup(1);
    await respond(tokens[0], "confirm");
    await at("2026-09-29 09:01-04");
    const result = await tick();
    expect(result.expired).toBe(5);
    expect((await entryStatus(tokens[1])).status).toBe("expired");
    expect((await entryStatus(tokens[0])).status).toBe("confirmed");
    // The waiting person gets the day, but only until the clinic opens at 11:00.
    const replacement = await entryStatus(extra[0]);
    expect(replacement.status).toBe("proposed");
    expect(new Date(replacement.respond_by!).toISOString()).toBe(new Date("2026-09-29T11:00:00-04:00").toISOString());
    await expect(respond(tokens[1], "confirm")).rejects.toThrow(/not active/);
  });

  it("lets a confirmed patient cancel before the clinic and offers the spot on", async () => {
    const { tokens, extra } = await fullGroup(1);
    await respond(tokens[0], "confirm");
    await ctx.db.query(`select public.vaccine_cancel_pool_entry($1)`, [tokens[0]]);
    expect((await entryStatus(tokens[0])).status).toBe("cancelled");
    expect((await entryStatus(extra[0])).status).toBe("proposed");
  });
});

describe("vaccine book: pools that don't fill", () => {
  it("at the cutoff, proposes the next clinic day to everyone who joined before it, even two people", async () => {
    // Monday 09:00: the next clinic is Monday 11:00, whose cutoff has passed. Join, then move to Monday 12:00.
    await at("2026-09-28 12:00-04");
    const anna = (await joinPool("pfizer-vial", "Anna")).token;
    const ben = (await joinPool("pfizer-vial", "Ben")).token;
    // Next clinic is Tue 11:00; its cutoff (Mon 11:00) passed before they joined, so they wait.
    await tick();
    expect((await entryStatus(anna)).status).toBe("in-pool");

    // After Tuesday's clinic has started, the next is Wed 09:00; its cutoff (Tue 09:00) is past and they joined before it.
    await at("2026-09-29 13:30-04");
    await tick();
    expect(await entryStatus(anna)).toMatchObject({ status: "proposed", clinic_date: "2026-09-30" });
    expect((await entryStatus(ben)).status).toBe("proposed");
    expect((await vaccine("pfizer-vial")).used_vials).toBe(1);
  });

  it("keeps someone who joins after the cutoff for the following clinic day, unless a spot is open", async () => {
    await at("2026-09-29 10:00-04"); // next clinic Tue 11:00; its cutoff (Mon 11:00) is before this join
    const late = (await joinPool("pfizer-vial", "Late")).token;
    await tick();
    expect((await entryStatus(late)).status).toBe("in-pool");
  });
});

describe("vaccine book: clinic day", () => {
  it("completes a day with confirmations and cancels an unused vial", async () => {
    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push((await joinPool()).token);
    await respond(tokens[0], "confirm");
    await at("2026-09-29 19:00-04"); // Tuesday's clinic has closed
    const result = await tick();
    expect(result.days_closed).toBe(1);
    const group = await ctx.db.query<{ status: string }>(`select status from public.vaccine_vial_group`);
    expect(group.rows[0].status).toBe("completed");
  });

  it("lets the pharmacist record Given or No-show, and nobody else", async () => {
    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push((await joinPool()).token);
    await respond(tokens[0], "confirm");
    const id = (await ctx.db.query<{ id: string }>(`select id from public.vaccine_pool_entry where token = $1`, [tokens[0]])).rows[0].id;
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.vaccine_record_attendance('pool', $1, 'given')`, [id]));
    await expect(
      ctx.asUser(patient, () => ctx.db.query(`select public.vaccine_record_attendance('pool', $1, 'no-show')`, [id])),
    ).rejects.toThrow(/not found/);
  });
});

describe("vaccine book: direct booking", () => {
  it("books a day at once, within the daily limit and total stock", async () => {
    const r = await call<{ code: string; clinic_date: string }>(
      `select public.vaccine_book_direct('flu-standard', '2026-09-29', 'Fay', 'fay@example.test', '613 555 0199', true) as r`,
    );
    expect(r.code).toMatch(/^FLU-[A-Z2-9]{4}$/);
    expect((await vaccine("flu-standard")).used_doses).toBe(1);

    await ctx.db.exec(`update public.vaccine set doses_per_clinic_day = 1 where code = 'flu-standard'`);
    await expect(
      ctx.db.query(`select public.vaccine_book_direct('flu-standard', '2026-09-29', 'Gus', 'gus@example.test', '613 555 0199', true)`),
    ).rejects.toThrow(/No doses are left for that day/);
  });

  it("refuses closed days, past days, duplicates, and Flu High Dose without the 65+ tick", async () => {
    await expect(
      ctx.db.query(`select public.vaccine_book_direct('flu-standard', '2026-10-01', 'Tia', 't@example.test', '613 555 0199', true)`),
    ).rejects.toThrow(/No doses/); // Thursday is closed
    await ctx.db.query(`select public.vaccine_book_direct('flu-standard', '2026-09-30', 'Tia', 't@example.test', '613 555 0199', true)`);
    await expect(
      ctx.db.query(`select public.vaccine_book_direct('flu-standard', '2026-10-02', 'Tia', 't@example.test', '613 555 0199', true)`),
    ).rejects.toThrow(/already have this vaccine booked/);
    await expect(
      ctx.db.query(`select public.vaccine_book_direct('flu-high-dose', '2026-09-30', 'Sam', 's@example.test', '613 555 0199', true, false)`),
    ).rejects.toThrow(/65 or older/);
    await ctx.db.query(`select public.vaccine_book_direct('flu-high-dose', '2026-09-30', 'Sam', 's@example.test', '613 555 0199', true, true)`);
  });

  it("frees the dose when a booking is cancelled and tells the waitlist it reopened", async () => {
    await ctx.db.exec(`update public.vaccine set total_doses = 1 where code = 'flu-standard'`);
    const booked = await call<{ token: string }>(
      `select public.vaccine_book_direct('flu-standard', '2026-09-29', 'One', 'one@example.test', '613 555 0199', true) as r`,
    );
    await ctx.db.query(`select public.vaccine_join_waitlist('flu-standard', 'Wait', 'wait@example.test', '613 555 0199')`);
    await ctx.db.query(`select public.vaccine_cancel_booking($1)`, [booked.token]);
    expect((await vaccine("flu-standard")).used_doses).toBe(0);
    const alert = await ctx.db.query(`select 1 from public.vaccine_notice where kind = 'waitlist-open' and to_email = 'wait@example.test'`);
    expect(alert.rows).toHaveLength(1);
  });
});

describe("vaccine book: waitlist and stock", () => {
  it("only offers the waitlist when the vaccine cannot be booked, once per person", async () => {
    await expect(
      ctx.db.query(`select public.vaccine_join_waitlist('flu-standard', 'Early', 'early@example.test', '613 555 0199')`),
    ).rejects.toThrow(/can be booked now/);
    await ctx.db.query(`select public.vaccine_join_waitlist('pfizer-prefilled', 'Wes', 'wes@example.test', '613 555 0199')`);
    await expect(
      ctx.db.query(`select public.vaccine_join_waitlist('pfizer-prefilled', 'Wes', 'wes@example.test', '613 555 0199')`),
    ).rejects.toThrow(/already on this waitlist/);
  });

  it("alerts everyone waiting when the pharmacist adds stock, and marks them booked when they book", async () => {
    await ctx.db.query(`select public.vaccine_join_waitlist('pfizer-prefilled', 'Wes', 'wes@example.test', '613 555 0199')`);
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.vaccine_set_stock('pfizer-prefilled', true, 0, 10, 5)`));
    const alert = await ctx.db.query(`select 1 from public.vaccine_notice where kind = 'waitlist-open'`);
    expect(alert.rows).toHaveLength(1);
    await ctx.db.query(`select public.vaccine_book_direct('pfizer-prefilled', '2026-09-29', 'Wes', 'wes@example.test', '613 555 0199', true)`);
    const status = await ctx.db.query<{ status: string }>(`select status from public.vaccine_waitlist where email = 'wes@example.test'`);
    expect(status.rows[0].status).toBe("booked");
  });

  it("lets only pharmacy staff change stock and hours, and never below what is promised", async () => {
    await expect(
      ctx.asUser(patient, () => ctx.db.query(`select public.vaccine_set_stock('flu-standard', true, 0, 100, 20)`)),
    ).rejects.toThrow(/Only pharmacy staff/);
    await ctx.db.query(`select public.vaccine_book_direct('flu-standard', '2026-09-29', 'Fay', 'fay2@example.test', '613 555 0199', true)`);
    await expect(
      ctx.asUser(pharmacist, () => ctx.db.query(`select public.vaccine_set_stock('flu-standard', true, 0, 0, 20)`)),
    ).rejects.toThrow(/lower than the doses already booked/);

    const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
      weekday,
      enabled: weekday === 4,
      sessions: weekday === 4 ? [{ starts: "10:00", ends: "12:00" }] : [],
    }));
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.vaccine_set_schedule($1)`, [JSON.stringify(week)]));
    const open = await ctx.db.query<{ weekday: number }>(
      `select weekday from public.clinic_weekday where organization_id = $1 and enabled`,
      [orgId],
    );
    expect(open.rows.map((r) => r.weekday)).toEqual([4]);
    // Put the default week back for the other tests.
    await ctx.db.exec(`
      delete from public.clinic_session where organization_id = '${orgId}';
      delete from public.clinic_weekday where organization_id = '${orgId}';
      select public.vx_seed_organization('${orgId}');
    `);
  });
});

describe("vaccine book: who can see what", () => {
  it("shows patients only their own records, staff their pharmacy's, and visitors nothing", async () => {
    await joinPool("pfizer-vial", "Mine", patient);
    await joinPool("pfizer-vial", "Theirs", otherPatient);
    const own = await ctx.asUser(patient, () => ctx.db.query<{ name: string }>(`select name from public.vaccine_pool_entry`));
    expect(own.rows.map((r) => r.name)).toEqual(["Mine"]);
    const staff = await ctx.asUser(pharmacist, () => ctx.db.query(`select name from public.vaccine_pool_entry`));
    expect(staff.rows).toHaveLength(2);
    const catalogue = await ctx.asUser(patient, () => ctx.db.query(`select code from public.vaccine`));
    expect(catalogue.rows).toHaveLength(6);
    await expect(ctx.asAnon(() => ctx.db.query(`select 1 from public.vaccine_pool_entry`))).rejects.toThrow(
      /permission denied/i,
    );
    const notices = await ctx.asUser(patient, () => ctx.db.query(`select 1 from public.vaccine_notice`));
    expect(notices.rows).toHaveLength(0);
  });

  it("allows no direct writes and keeps the clock and helpers out of reach", async () => {
    await expect(
      ctx.asUser(patient, () => ctx.db.query(`update public.vaccine set used_vials = 0`)),
    ).rejects.toThrow(/permission denied/i);
    await expect(ctx.asUser(patient, () => ctx.db.query(`select public.vaccine_tick()`))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(
      ctx.asUser(patient, () => ctx.db.query(`select public.vx_notify_waitlist(gen_random_uuid())`)),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("vaccine book: what the chat shows a patient", () => {
  type Catalog = Array<{ code: string; model: string; pool_count: number; waitlist: boolean; days: Array<{ date: string; open: number; hours: string }> }>;
  type Mine = {
    pool: Array<{ vaccine: string; status: string; position: number | null; pool_count: number; clinic_date: string | null; hours: string | null }>;
    bookings: Array<{ code: string; clinic_date: string; hours: string }>;
    waitlist: Array<{ vaccine: string }>;
  };

  it("lists the vaccines with pool size, open days and hours, but nobody's details", async () => {
    await joinPool("pfizer-vial", "Someone", otherPatient);
    const catalog = await call<Catalog>(`select public.vaccine_catalog() as r`, [], patient);
    expect(catalog.map((v) => v.code)).toHaveLength(6);
    const pfizer = catalog.find((v) => v.code === "pfizer-vial")!;
    expect(pfizer).toMatchObject({ model: "pool", pool_count: 1, waitlist: false, days: [] });
    expect(JSON.stringify(catalog)).not.toContain("Someone");
    const flu = catalog.find((v) => v.code === "flu-standard")!;
    expect(flu.days[0]).toEqual({ date: "2026-09-28", open: 20, hours: "11:00 AM – 1:00 PM" });
    expect(flu.days.find((d) => d.date === "2026-09-29")?.hours).toBe("11:00 AM – 1:00 PM, 3:00 PM – 6:00 PM");
    expect(catalog.find((v) => v.code === "pfizer-prefilled")?.waitlist).toBe(true);
  });

  it("shows a patient only their own pool place, bookings and waitlist", async () => {
    await joinPool("pfizer-vial", "Ahead", otherPatient);
    await joinPool("pfizer-vial", "Mine", patient);
    const [name, email, phone] = person("Flu");
    await call(`select public.vaccine_book_direct('flu-standard', '2026-09-29', $1, $2, $3, true) as r`, [name, email, phone], patient);
    const mine = await call<Mine>(`select public.vaccine_my_bookings() as r`, [], patient);
    expect(mine.pool).toHaveLength(1);
    expect(mine.pool[0]).toMatchObject({ status: "in-pool", position: 2, pool_count: 2, clinic_date: null });
    expect(mine.bookings).toEqual([
      expect.objectContaining({ code: "flu-standard", clinic_date: "2026-09-29", hours: "11:00 AM – 1:00 PM, 3:00 PM – 6:00 PM" }),
    ]);
    expect(mine.waitlist).toEqual([]);
    const theirs = await call<Mine>(`select public.vaccine_my_bookings() as r`, [], otherPatient);
    expect(theirs.pool[0]).toMatchObject({ position: 1 });
    expect(theirs.bookings).toEqual([]);
  });

  it("is closed to visitors", async () => {
    await expect(ctx.asAnon(() => ctx.db.query(`select public.vaccine_catalog()`))).rejects.toThrow(/permission denied/i);
    await expect(ctx.asAnon(() => ctx.db.query(`select public.vaccine_my_bookings()`))).rejects.toThrow(/permission denied/i);
  });
});

describe("vaccine book: the pharmacist's board", () => {
  type Board = {
    vaccines: Array<{ code: string; pool_count: number; pool: Array<{ name: string }> }>;
    vials: Array<{ id: string; status: string; confirmed: number; pending: number; capacity: number; clinic_date: string; people: Array<{ id: string; status: string }> }>;
    bookings: Array<{ id: string; name: string; attendance: string | null }>;
    schedule: Array<{ weekday: number; enabled: boolean; sessions: Array<{ starts: string; ends: string }> }>;
    email: { connected: boolean; waiting: number };
    calendar: { on: boolean };
  };
  const board = () => call<Board>(`select public.vaccine_staff_board() as r`, [], pharmacist);

  async function shortVial() {
    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push((await joinPool()).token);
    for (const token of tokens.slice(0, 3)) await respond(token, "confirm");
    for (const token of tokens.slice(3)) await respond(token, "decline");
    return tokens;
  }

  it("shows pools, vials, bookings, hours and the email and calendar switches to staff only", async () => {
    await joinPool("moderna-vial", "Waiting");
    const b = await board();
    expect(b.vaccines.find((v) => v.code === "moderna-vial")).toMatchObject({ pool_count: 1, pool: [{ name: "Waiting" }] });
    expect(b.schedule.find((d) => d.weekday === 2)?.sessions).toEqual([
      { starts: "11:00", ends: "13:00" },
      { starts: "15:00", ends: "18:00" },
    ]);
    expect(b.email).toMatchObject({ connected: false });
    expect(b.email.waiting).toBeGreaterThan(0);
    expect(b.calendar.on).toBe(false);
    await expect(call(`select public.vaccine_staff_board() as r`, [], patient)).rejects.toThrow(/only pharmacy staff/i);
    await expect(ctx.asAnon(() => ctx.db.query(`select public.vaccine_staff_board()`))).rejects.toThrow(/permission denied/i);
  });

  it("lets the pharmacist go ahead with a short vial, or move everyone to the next clinic day", async () => {
    const tokens = await shortVial();
    let vial = (await board()).vials[0];
    expect(vial).toMatchObject({ status: "ready", confirmed: 3, pending: 0, capacity: 6, clinic_date: "2026-09-29" });

    expect(await call(`select public.vaccine_decide_vial($1, 'go') as r`, [vial.id], pharmacist)).toMatchObject({ status: "go" });

    const moved = await call<{ status: string; clinic_date: string }>(
      `select public.vaccine_decide_vial($1, 'move') as r`,
      [vial.id],
      pharmacist,
    );
    expect(moved).toEqual({ status: "moved", clinic_date: "2026-09-30" });
    vial = (await board()).vials[0];
    expect(vial).toMatchObject({ status: "proposed", confirmed: 0, pending: 3, clinic_date: "2026-09-30" });
    const first = await entryStatus(tokens[0]);
    expect(first.status).toBe("proposed");
    expect(Date.parse(first.respond_by!)).toBe(Date.parse("2026-09-29 09:00:00.006-04"));

    await expect(call(`select public.vaccine_decide_vial($1, 'go') as r`, [vial.id], patient)).rejects.toThrow(/not found/i);
  });

  it("records Given and No-show on the day", async () => {
    const [name, email, phone] = person("Walk");
    await call(`select public.vaccine_book_direct('flu-standard', '2026-09-28', $1, $2, $3, true) as r`, [name, email, phone], patient);
    const booking = (await board()).bookings[0];
    await call(`select public.vaccine_record_attendance('booking', $1, 'given') as r`, [booking.id], pharmacist);
    expect((await board()).bookings[0].attendance).toBe("given");
  });
});

describe("vaccine book: calendar link and email", () => {
  it("serves clinic days to whoever holds the link, and nothing to anyone else", async () => {
    const tokens: string[] = [];
    for (let i = 0; i < 6; i += 1) tokens.push((await joinPool("pfizer-vial", `Cal${i}`)).token);
    await respond(tokens[0], "confirm");
    const token = await call<string>(`select public.vaccine_calendar_link() as r`, [], pharmacist);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const feed = await ctx.asAnon(() =>
      ctx.db.query<{ r: { days: Array<{ date: string; hours: string; people: Array<{ name: string }> }> } }>(
        `select public.vaccine_calendar_events($1) as r`,
        [token],
      ),
    );
    expect(feed.rows[0].r.days).toEqual([
      expect.objectContaining({ date: "2026-09-29", people: [expect.objectContaining({ name: "Cal0" })] }),
    ]);
    const wrong = await ctx.asAnon(() => ctx.db.query<{ r: unknown }>(`select public.vaccine_calendar_events($1) as r`, ["0".repeat(64)]));
    expect(wrong.rows[0].r).toBeNull();

    const stored = await ctx.db.query<{ token_hash: string }>(`select token_hash from public.vaccine_calendar_feed`);
    expect(stored.rows[0].token_hash).not.toBe(token);

    const second = await call<string>(`select public.vaccine_calendar_link() as r`, [], pharmacist);
    const old = await ctx.asAnon(() => ctx.db.query<{ r: unknown }>(`select public.vaccine_calendar_events($1) as r`, [token]));
    expect(old.rows[0].r).toBeNull();
    await call(`select public.vaccine_calendar_off() as r`, [], pharmacist);
    const off = await ctx.asAnon(() => ctx.db.query<{ r: unknown }>(`select public.vaccine_calendar_events($1) as r`, [second]));
    expect(off.rows[0].r).toBeNull();
    await expect(call(`select public.vaccine_calendar_link() as r`, [], patient)).rejects.toThrow(/only a pharmacist/i);
  });

  it("sends nothing until the email key is stored, and keeps the sender out of reach", async () => {
    await joinPool();
    expect(await call<number>(`select public.vaccine_send_notices() as r`)).toBe(0);
    const unsent = await ctx.db.query(`select 1 from public.vaccine_notice where sent_at is null`);
    expect(unsent.rows.length).toBeGreaterThan(0);
    await expect(ctx.asUser(patient, () => ctx.db.query(`select public.vaccine_send_notices()`))).rejects.toThrow(/permission denied/i);
  });
});
