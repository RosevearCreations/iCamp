import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { receivingLedger306 } from "../lib/build306/receiving-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD306_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  other = randomUUID();
const line = "CR-T-PURCHASE-ORDER-LINES-9001",
  bad = "CR-T-PURCHASE-ORDER-LINES-9002",
  material = "CR-T-MATERIALS-9001";
const f = async (id, section, payload) =>
  a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
async function run(client, user, input) {
  await client.query("begin");
  try {
    const r = await receivingLedger306(client, user, input);
    await client.query("commit");
    return r;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}
try {
  const order = "CR-T-PURCHASE-ORDERS-9001",
    cancelled = "CR-T-PURCHASE-ORDERS-9002",
    closedLine = "CR-T-PURCHASE-ORDER-LINES-9003";
  await f(order, "purchase_orders", { status: "partial" });
  await f(cancelled, "purchase_orders", { status: "cancelled" });
  await f(closedLine, "purchase_order_lines", {
    purchase_order_id: cancelled,
    material_id: material,
    ordered_qty: 10,
    received_qty: 0,
  });
  await f(line, "purchase_order_lines", {
    purchase_order_id: order,
    material_id: material,
    ordered_qty: 10,
    received_qty: 4,
  });
  await f(bad, "purchase_order_lines", {
    purchase_order_id: order,
    material_id: material,
    ordered_qty: 10,
    received_qty: 4,
  });
  await f("CR-T-PURCHASE-RECEIPTS-9001", "purchase_receipts", {
    purchase_order_line_id: line,
    quantity: 4,
  });
  const first = { requestId: randomUUID(), lineId: line, quantity: "2" };
  assert.equal(await run(a, actor, { ...first, lineId: closedLine }), "closed");
  await assert.rejects(
    a.query(
      "insert into icamp_private.rosevear_purchase_receipts306(request_id,line_id,material_id,quantity,recorded_by) values($1,$2,$3,1,$4)",
      [randomUUID(), closedLine, material, actor],
    ),
    /closed or unavailable/,
  );
  assert.equal(await run(a, actor, { ...first, quantity: "1.5" }), "invalid");
  assert.equal(await run(a, actor, { ...first, lineId: bad }), "reconcile");
  assert.equal(await run(a, actor, { ...first, quantity: "7" }), "excess");
  assert.equal(await run(a, actor, first), "received");
  assert.equal(await run(b, actor, first), "replayed");
  assert.equal(await run(b, other, first), "conflict");
  assert.equal(await run(b, actor, { ...first, quantity: "3" }), "conflict");
  const winner = { requestId: randomUUID(), lineId: line, quantity: "4" };
  await a.query("begin");
  assert.equal(await receivingLedger306(a, actor, winner), "received");
  const loser = run(b, other, {
    requestId: randomUUID(),
    lineId: line,
    quantity: "1",
  });
  let blocked = false;
  for (let i = 0; i < 100; i++) {
    if (
      (
        await a.query("select $1::int=any(pg_blocking_pids($2)) as blocked", [
          a.processID,
          b.processID,
        ])
      ).rows[0].blocked
    ) {
      blocked = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await a.query("commit");
  assert.ok(blocked);
  assert.equal(await loser, "excess");
  const summary = await run(b, other, null);
  const saved = summary.lines.find((x) => x.id === line);
  assert.deepEqual([saved.baseline, saved.saved, saved.remaining], [4, 6, 0]);
  assert.equal(
    summary.movements.find((x) => x.material_id === material).received,
    6,
  );
  assert.equal(summary.recent.filter((x) => x.line_id === line).length, 2);
  await assert.rejects(
    a.query(
      "insert into icamp_private.rosevear_purchase_receipts306(request_id,line_id,material_id,quantity,recorded_by) values($1,$2,$3,1,$4)",
      [randomUUID(), line, material, actor],
    ),
    /exceeds remaining/,
  );
  await assert.rejects(
    a.query(
      "update icamp_private.rosevear_purchase_receipts306 set quantity=3 where request_id=$1",
      [first.requestId],
    ),
    /append-only/,
  );
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_purchase_receipts306 where request_id=$1",
      [first.requestId],
    ),
    /append-only/,
  );
  console.log(
    "306 PASS serialized purchase receiving, idempotent replay, immutable receipt, original reconciliation and material totals",
  );
} finally {
  await a.end();
  await b.end();
}
