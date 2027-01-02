import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { orderSummary307 } from "../lib/build307/orders-ledger.mjs";
import { receivingLedger306 } from "../lib/build306/receiving-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD307_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const supplier = "CR-T-SUPPLIERS-9101",
  material = "CR-T-MATERIALS-9101",
  actor = randomUUID();
const order = (n) => "CR-T-PURCHASE-ORDERS-" + n;
const line = (n) => "CR-T-PURCHASE-ORDER-LINES-" + n;
async function f(id, section, payload) {
  await c.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
try {
  await f(supplier, "suppliers", {
    name: "CI fictional supplier",
    terms_days: 30,
    status: "test_only",
    ordering_enabled: false,
  });
  for (const [n, status, baseline, total] of [
    [9101, "ordered", 0, 1250],
    [9102, "cancelled", 0, 1250],
    [9103, "partial", 2, 1250],
    [9104, "ordered", 0, 1200],
    [9105, "received", 5, 1250],
    [9106, "partial", 2, 1250],
  ]) {
    await f(order(n), "purchase_orders", {
      supplier_id: supplier,
      status,
      ordered_on: "2026-05-01",
      expected_on: "2026-05-10",
      total_cents: total,
    });
    await f(line(n), "purchase_order_lines", {
      purchase_order_id: order(n),
      material_id: material,
      ordered_qty: 5,
      received_qty: baseline,
      unit_cents: 250,
      line_total_cents: 1250,
    });
    if (baseline > 0 && n !== 9106)
      await f("CR-T-PURCHASE-RECEIPTS-" + n, "purchase_receipts", {
        purchase_order_line_id: line(n),
        quantity: baseline,
      });
  }
  const summary = async () => {
    const v = await orderSummary307(c);
    assert.equal(
      v.suppliers.find((s) => s.id === supplier).ordering_enabled,
      false,
    );
    return new Map(
      v.orders.filter((o) => o.supplier_id === supplier).map((o) => [o.id, o]),
    );
  };
  const first = await summary();
  assert.deepEqual(
    [...first.values()].map((o) => o.lifecycle),
    ["ordered", "cancelled", "partial", "reconcile", "received", "reconcile"],
  );
  await c.query("begin");
  assert.equal(
    await receivingLedger306(c, actor, {
      lineId: line(9101),
      quantity: "2",
      requestId: randomUUID(),
    }),
    "received",
  );
  await c.query("commit");
  assert.equal((await summary()).get(order(9101)).lifecycle, "partial");
  await c.query("begin");
  assert.equal(
    await receivingLedger306(c, actor, {
      lineId: line(9101),
      quantity: "3",
      requestId: randomUUID(),
    }),
    "received",
  );
  await c.query("commit");
  const last = await summary();
  assert.equal(last.get(order(9101)).lifecycle, "received");
  assert.equal(last.get(order(9101)).imported_status, "ordered");
  assert.equal(last.get(order(9101)).added, 5);
  assert.equal(last.get(order(9102)).lifecycle, "cancelled");
  console.log(
    "307 PASS supplier directory, lifecycle progression, immutable source, cancelled order, missing baseline and cents reconciliation",
  );
} finally {
  await c.end();
}
