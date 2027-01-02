import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { marinaLedger314 } from "../lib/build314/marina-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD314_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  bookingId = randomUUID(),
  berth = "CR-T-BERTH-INVENTORY-9801",
  boat = "CR-T-BOAT-REVIEWS-9801";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const r = await marinaLedger314(c, actor, input);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
const reserve = (id) =>
  a.query(
    "insert into icamp_private.rosevear_berth_nights293(berth_id,boat_id,night,booking_id,recorded_by) select $1,$2,'2027-08-10'::date+i,$3,$4 from generate_series(0,2)i",
    [berth, boat, id, actor],
  );
try {
  await f(berth, "berth_inventory", { status: "fictional_available" });
  await f(boat, "boat_reviews", {
    review_state: "approved_demo",
    actual_launch_authorized: false,
  });
  await reserve(bookingId);
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_berth_nights293 where booking_id=$1",
      [bookingId],
    ),
    /audited cancellation/,
  );
  const input = { bookingId, requestId: randomUUID() };
  await a.query("begin");
  assert.equal(await marinaLedger314(a, actor, input), "cancelled");
  const replay = run(b, input);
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
  assert.equal(await replay, "replayed");
  assert.equal(await run(a, { ...input, requestId: randomUUID() }), "conflict");
  const snap = await run(a, null);
  assert.ok(!snap.stays.some((x) => x.booking_id === bookingId));
  assert.equal(
    snap.cancelled.find((x) => x.booking_id === bookingId).night_count,
    3,
  );
  await assert.rejects(reserve(bookingId), /cannot be reused/);
  await reserve(randomUUID());
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_berth_cancellations314 where booking_id=$1",
      [bookingId],
    ),
    /append-only/,
  );
  console.log(
    "314 PASS audited cancellation, atomic release, retry contention, immutable history and rebooking released nights",
  );
} finally {
  await a.end();
  await b.end();
}
