import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { waitlistLedger313 } from "../lib/build313/waitlist-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD313_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID();
const employee = "CR-T-EMPLOYEES-9701",
  event = "CR-T-RECREATION-EVENTS-9701",
  first = "CR-T-EVENT-REGISTRATIONS-9701",
  second = "CR-T-EVENT-REGISTRATIONS-9702";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const r = await waitlistLedger313(c, actor, input);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(employee, "employees", { status: "active_demo" });
  await f("CR-T-QUALIFICATIONS-9701", "qualifications", {
    employee_id: employee,
    status: "simulated_approved",
    expires_on: "2027-08-10",
  });
  await f(event, "recreation_events", {
    name: "CI event",
    state: "scheduled_demo",
    staff_id: employee,
    facility_code: "CI-9701",
    capacity: 2,
    start_at: "2027-08-10T09:00:00-04:00",
    end_at: "2027-08-10T11:00:00-04:00",
  });
  for (const id of [first, second])
    await f(id, "event_registrations", {
      event_id: event,
      state: "waitlist_demo",
      party_size: 2,
      real_notification: false,
    });
  const action = (registrationId, action) => ({
    requestId: randomUUID(),
    registrationId,
    action,
  });
  assert.equal(await run(a, action(second, "promote")), "queue");
  const promote = action(first, "promote");
  await a.query("begin");
  assert.equal(await waitlistLedger313(a, actor, promote), "recorded");
  const contender = run(b, action(second, "promote"));
  let blocked = false;
  for (let i = 0; i < 100; i++) {
    if (
      (
        await a.query("select $1::int=any(pg_blocking_pids($2)) blocked", [
          a.processID,
          b.processID,
        ])
      ).rows[0].blocked
    ) {
      blocked = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  await a.query("commit");
  assert.ok(blocked);
  assert.equal(await contender, "capacity");
  assert.equal(await run(b, promote), "replayed");
  assert.equal(await run(a, action(first, "cancel")), "recorded");
  assert.equal(await run(b, action(second, "promote")), "recorded");
  const final = (await run(a, null)).schedule.find((e) => e.id === event);
  assert.equal(final.confirmed, 2);
  assert.equal(final.waiting, 0);
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_event_waitlist313 where request_id=$1",
      [promote.requestId],
    ),
    /append-only/,
  );
  assert.ok((await run(a, null)).recent.every((r) => !r.real_notification));
  console.log(
    "313 PASS deterministic waitlist order, contention capacity, replay, cancellation, no notification and immutable history",
  );
} finally {
  await a.end();
  await b.end();
}
