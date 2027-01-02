import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { stockLedger308 } from "../lib/build308/stock-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD308_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  material = "CR-T-MATERIALS-9201",
  bad = "CR-T-MATERIALS-9202";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const v = await stockLedger308(c, actor, input);
    await c.query("commit");
    return v;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(material, "materials", {
    name: "CI material",
    sku: "CI-9201",
    unit: "unit",
    opening_qty: 10,
    closing_qty: 8,
    reorder_level: 3,
  });
  await f(bad, "materials", {
    name: "CI bad balance",
    sku: "CI-9202",
    unit: "unit",
    opening_qty: 10,
    closing_qty: 9,
    reorder_level: 3,
  });
  await f("CR-T-STOCK-MOVEMENTS-9201", "stock_movements", {
    material_id: material,
    kind: "opening",
    quantity_delta: 10,
  });
  await f("CR-T-STOCK-MOVEMENTS-9202", "stock_movements", {
    material_id: material,
    kind: "consumption",
    quantity_delta: -2,
  });
  const get = async () =>
    (await run(a, null)).stock.find((s) => s.id === material);
  assert.equal((await get()).central, 8);
  const first = {
    requestId: randomUUID(),
    materialId: material,
    from: "central",
    to: "maintenance",
    quantity: "3",
  };
  assert.equal(await run(a, { ...first, materialId: bad }), "reconcile");
  assert.equal(await run(a, { ...first, to: "central" }), "invalid");
  assert.equal(await run(a, first), "transferred");
  assert.equal(await run(b, first), "replayed");
  assert.equal(await run(b, { ...first, quantity: "2" }), "conflict");
  const second = {
    requestId: randomUUID(),
    materialId: material,
    from: "central",
    to: "camp_store",
    quantity: "5",
  };
  await a.query("begin");
  assert.equal(await stockLedger308(a, actor, second), "transferred");
  const contender = run(b, {
    ...second,
    requestId: randomUUID(),
    quantity: "1",
  });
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
  assert.equal(await contender, "insufficient");
  const third = {
    requestId: randomUUID(),
    materialId: material,
    from: "maintenance",
    to: "central",
    quantity: "1",
  };
  assert.equal(await run(a, third), "transferred");
  const s = await get();
  assert.deepEqual([s.central, s.maintenance, s.camp_store], [1, 2, 5]);
  await assert.rejects(
    a.query(
      "insert into icamp_private.rosevear_stock_transfers308(request_id,material_id,from_bin,to_bin,quantity,recorded_by) values($1,$2,'central','maintenance',2,$3)",
      [randomUUID(), material, actor],
    ),
    /exceeds available/,
  );
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_stock_transfers308 where request_id=$1",
      [first.requestId],
    ),
    /append-only/,
  );
  console.log(
    "308 PASS baseline, bin conservation, exact replay, serialized contention, direct overdraw and append-only guards",
  );
} finally {
  await a.end();
  await b.end();
}
