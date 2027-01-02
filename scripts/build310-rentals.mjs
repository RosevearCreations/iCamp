import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { rentalLedger310 } from "../lib/build310/rentals-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD310_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID();
const asset = "CR-T-RENTAL-ASSETS-9401",
  rate = "CR-T-RENTAL-RATES-9401",
  r1 = "CR-T-RENTAL-REQUESTS-9401",
  r2 = "CR-T-RENTAL-REQUESTS-9402";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const r = await rentalLedger310(c, actor, input);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(asset, "rental_assets", {
    state: "available_demo",
    name: "CI asset",
    rate_id: rate,
    physical_safety_certified: false,
  });
  await f(rate, "rental_rates", {
    simulation: true,
    currency: "CAD",
    deposit_cents: 2500,
  });
  for (const id of [r1, r2])
    await f(id, "rental_requests", {
      state: "requested_demo",
      simulation: true,
      asset_id: asset,
      rate_id: rate,
    });
  const event = (rentalId, action) => ({
    requestId: randomUUID(),
    rentalId,
    action,
  });
  const e = event(r1, "reserve");
  await a.query("begin");
  assert.equal(await rentalLedger310(a, actor, e), "recorded");
  const other = run(b, event(r2, "reserve"));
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
  assert.equal(await other, "unavailable");
  assert.equal(await run(b, e), "replayed");
  assert.equal(await run(a, event(r1, "pickup")), "recorded");
  assert.equal(
    (await run(a, null)).rentals.find((x) => x.id === r1).held_cents,
    "2500",
  );
  assert.equal(await run(a, event(r1, "cancel")), "invalid_transition");
  assert.equal(await run(a, event(r1, "return")), "recorded");
  assert.equal(
    (await run(a, null)).rentals.find((x) => x.id === r1).held_cents,
    "0",
  );
  assert.equal(await run(a, event(r2, "reserve")), "recorded");
  await assert.rejects(
    a.query(
      "insert into icamp_private.rosevear_rental_events310(request_id,rental_id,action,recorded_by,real_charge) values($1,$2,'pickup',$3,true)",
      [randomUUID(), r2, actor],
    ),
    /check constraint/,
  );
  const cancellation = event(r2, "cancel");
  assert.equal(await run(a, cancellation), "recorded");
  assert.ok(
    (await run(a, null)).recent.every(
      (x) => !x.real_charge && !x.physical_handover,
    ),
  );
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_rental_events310 where request_id=$1",
      [e.requestId],
    ),
    /append-only/,
  );
  console.log(
    "310 PASS contention, reserve, simulated deposit hold/release, exact replay, cancel, no real charge or physical handover",
  );
} finally {
  await a.end();
  await b.end();
}
