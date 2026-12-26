import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import pg from "pg";

if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD302_STOCK_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw new Error(
    "Build302 stock acceptance requires the isolated CI database.",
  );

const clients = Array.from(
  { length: 3 },
  () =>
    new pg.Client({
      connectionString: process.env.DATABASE_URL,
      statement_timeout: 15000,
    }),
);
const [db, first, second] = clients;
const key = randomUUID().slice(0, 8);
async function one(client, sql, args = []) {
  const result = await client.query(sql, args);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}
try {
  await Promise.all(clients.map((c) => c.connect()));
  const { id: org } = await one(
    db,
    "insert into public.organizations(name,slug) values('Build302 fictional store',$1) returning id",
    ["build302-" + key],
  );
  const { id: camp } = await one(
    db,
    "insert into public.campgrounds(organization_id,name,slug) values($1,'Build302 synthetic campground',$2) returning id",
    [org, "build302-" + key],
  );
  const { id: user } = await one(
    db,
    "insert into icamp_private.user_accounts(email_normalized,account_type) values($1,'staff') returning id",
    ["build302-" + key + "@test.invalid"],
  );
  const { id: assignment } = await one(
    db,
    "insert into icamp_private.campground_assignments(user_id,organization_id,campground_id) values($1,$2,$3) returning id",
    [user, org, camp],
  );
  await one(
    db,
    "insert into icamp_private.campground_assignment_roles(assignment_id,role_id) select $1,id from icamp_private.roles where role_code='campground_manager' and role_kind='template' returning role_id",
    [assignment],
  );
  const { id: product } = await one(
    db,
    `insert into icamp_private.store_catalog_products(organization_id,campground_id,sku,name,description,category,created_by_user_id)
 values($1,$2,'CI302','Synthetic lantern','Single fictional item for isolated database verification.','essentials',$3) returning id`,
    [org, camp, user],
  );
  const location = randomUUID(),
    registers = [randomUUID(), randomUUID()];
  const post =
    "select * from icamp_private.post_store_stock_operation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)";
  async function begin(client) {
    await client.query("begin");
    await client.query("set local role icamp_app");
    await client.query("select set_config('icamp.user_id',$1,true)", [user]);
  }
  await begin(db);
  await one(
    db,
    `insert into icamp_private.store_stock_locations(id,organization_id,campground_id,location_code,display_name,created_by_user_id)
 values($1,$2,$3,'store_302','Fictional stockroom',$4) returning id`,
    [location, org, camp, user],
  );
  for (const [i, id] of registers.entries())
    await one(
      db,
      `insert into icamp_private.store_pos_sessions(id,organization_id,campground_id,register_code,opening_cash_cents,opened_by_user_id)
 values($1,$2,$3,$4,0,$5) returning id`,
      [id, org, camp, "test_302_" + i, user],
    );
  await one(db, post, [
    camp,
    randomUUID(),
    product,
    location,
    "opening_count",
    1,
    0,
    "ci302-opening",
    "Synthetic opening inventory only",
    null,
    null,
    null,
    null,
  ]);
  await db.query("commit");
  const sale = (i) => [
    camp,
    randomUUID(),
    product,
    location,
    "pos_sale",
    1,
    1,
    "ci302-register-" + i,
    "Synthetic unsettled sale only",
    null,
    null,
    registers[i],
    1299,
  ];
  const winner = sale(0),
    contender = sale(1);
  const { pid } = await one(second, "select pg_backend_pid() as pid");
  await Promise.all([begin(first), begin(second)]);
  assert.equal((await one(first, post, winner)).created, true);
  // Attach the rejection handler before polling so a premature failure is visible.
  const pending = one(second, post, contender).then(
    () => null,
    (error) => error,
  );
  let blocked = false;
  for (let i = 0; i < 100; i++) {
    const state = await one(
      db,
      "select cardinality(pg_blocking_pids($1))>0 as blocked",
      [pid],
    );
    if (state.blocked) {
      blocked = true;
      break;
    }
    await delay(25);
  }
  assert.ok(blocked, "Second register must wait for the first stock writer");
  await first.query("commit");
  const rejection = await pending;
  assert.match(rejection?.message ?? "", /Stock version changed/u);
  await second.query("rollback");
  await begin(first);
  assert.equal((await one(first, post, winner)).created, false);
  await first.query("commit");
  await begin(second);
  const refreshed = [...contender];
  refreshed[6] = 2;
  await assert.rejects(
    one(second, post, refreshed),
    /Insufficient available stock/u,
  );
  await second.query("rollback");
  const balance = await one(
    db,
    "select quantity_on_hand,row_version from icamp_private.store_stock_balances where campground_id=$1 and product_id=$2 and location_id=$3",
    [camp, product, location],
  );
  assert.equal(balance.quantity_on_hand, 0);
  assert.equal(Number(balance.row_version), 2);
  const event = await one(
    db,
    "select id,quantity_change,quantity_after,expected_cash_cents from icamp_private.store_stock_events where campground_id=$1 and product_id=$2 and kind='pos_sale'",
    [camp, product],
  );
  assert.equal(event.id, winner[1]);
  assert.equal(event.quantity_change, -1);
  assert.equal(event.quantity_after, 0);
  assert.equal(event.expected_cash_cents, 1299);
  console.log(
    "Build302 PASS: last item serialized across registers, stale and sold-out writes denied, exact retry did not decrement stock again. Synthetic unsettled evidence only.",
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
}
