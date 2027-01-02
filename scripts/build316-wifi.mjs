import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { wifiLedger316 } from "../lib/build316/wifi-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD316_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  entitlement = "CR-T-WIFI-ENTITLEMENTS-9901",
  pkg = "CR-T-WIFI-PACKAGES-9901";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const r = await wifiLedger316(c, actor, input);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(pkg, "wifi_packages", {
    enabled_demo: true,
    provider_activation: false,
    device_limit: 1,
    name: "CI fictional",
  });
  await f(entitlement, "wifi_entitlements", {
    state: "pending_demo",
    package_id: pkg,
    simulation: true,
    provider_activation: false,
    start_at: "2027-08-10T09:00:00-04:00",
    end_at: "2027-08-10T11:00:00-04:00",
  });
  const ev = (action, time, deviceReference) => ({
    requestId: randomUUID(),
    entitlementId: entitlement,
    action,
    exerciseAt: "2027-08-10T" + time + ":00-04:00",
    deviceReference,
  });
  assert.equal(
    await run(a, ev("attempt", "08:59", "SIM-DEVICE-01")),
    "deny_state",
  );
  assert.equal(await run(a, ev("activate", "09:00")), "activated_demo");
  const first = ev("attempt", "09:00", "SIM-DEVICE-01");
  await a.query("begin");
  assert.equal(await wifiLedger316(a, actor, first), "allow_simulated");
  const contender = run(b, ev("attempt", "09:00", "SIM-DEVICE-02"));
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
  assert.equal(await contender, "deny_device_limit");
  assert.equal(await run(a, first), "replayed:allow_simulated");
  assert.equal(
    await run(a, ev("attempt", "10:59", "SIM-DEVICE-01")),
    "allow_simulated",
  );
  assert.equal(
    await run(a, ev("attempt", "11:00", "SIM-DEVICE-01")),
    "deny_expired_or_inactive",
  );
  assert.equal(await run(a, ev("expire", "11:00")), "expired_demo");
  assert.equal(
    await run(a, ev("attempt", "11:01", "SIM-DEVICE-01")),
    "deny_state",
  );
  assert.equal(await run(a, ev("activate", "10:00")), "chronology");
  const s = await run(a, null);
  assert.equal(
    s.entitlements.find((e) => e.id === entitlement).state,
    "expired_demo",
  );
  assert.ok(s.recent.every((r) => !r.provider_activation));
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_wifi_events316 where request_id=$1",
      [first.requestId],
    ),
    /append-only/,
  );
  console.log(
    "316 PASS pending activation, serialized device limit, replay, expiry boundary, chronological guard and provider disabled",
  );
} finally {
  await a.end();
  await b.end();
}
