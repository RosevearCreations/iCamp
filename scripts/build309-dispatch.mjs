import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { dispatchLedger309 } from "../lib/build309/dispatch-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD309_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID();
const equipment = "CR-T-EQUIPMENT-9301",
  unavailable = "CR-T-EQUIPMENT-9302",
  crew = "CR-T-CREWS-9301",
  job = "CR-T-WORK-ORDERS-9301";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const v = await dispatchLedger309(c, actor, input);
    await c.query("commit");
    return v;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(equipment, "equipment", {
    name: "CI asset",
    state: "available",
    asset_code: "CI-9301",
  });
  await f(unavailable, "equipment", {
    name: "CI unavailable",
    state: "out_of_service",
    asset_code: "CI-9302",
  });
  await f(crew, "crews", { name: "CI crew", status: "active_demo" });
  await f(job, "work_orders", {
    equipment_id: equipment,
    crew_id: crew,
    status: "assigned",
    description: "CI task",
  });
  const dispatch = {
    requestId: randomUUID(),
    equipmentId: equipment,
    action: "dispatch",
    workOrder: job,
  };
  assert.equal(
    await run(a, { ...dispatch, equipmentId: unavailable }),
    "unavailable",
  );
  assert.equal(
    await run(a, { ...dispatch, workOrder: "CR-T-WORK-ORDERS-9999" }),
    "invalid_transition",
  );
  await a.query("begin");
  assert.equal(await dispatchLedger309(a, actor, dispatch), "recorded");
  const loser = run(b, { ...dispatch, requestId: randomUUID() });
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
  assert.equal(await loser, "invalid_transition");
  assert.equal(await run(b, dispatch), "replayed");
  const event = (action) => ({
    requestId: randomUUID(),
    equipmentId: equipment,
    action,
  });
  assert.equal(await run(a, event("breakdown")), "recorded");
  assert.equal(
    await run(a, { ...dispatch, requestId: randomUUID() }),
    "invalid_transition",
  );
  assert.equal(await run(a, event("recover")), "recorded");
  assert.equal(
    await run(a, { ...dispatch, requestId: randomUUID() }),
    "recorded",
  );
  assert.equal(await run(a, event("return")), "recorded");
  assert.equal(
    (await run(a, null)).equipment.find((e) => e.id === equipment).state,
    "available",
  );
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_equipment_events309 where request_id=$1",
      [dispatch.requestId],
    ),
    /append-only/,
  );
  console.log(
    "309 PASS dispatch contention, exact replay, breakdown inhibit, simulated recovery, return and immutable event history",
  );
} finally {
  await a.end();
  await b.end();
}
