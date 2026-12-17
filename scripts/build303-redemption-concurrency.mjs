import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import pg from "pg";

// Immutable synthetic records live only in the disposable CI service container.
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD303_CONCURRENCY_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw new Error("Build303 concurrency requires the isolated CI database.");

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
  statement_timeout: 15000,
});
const key = randomUUID();
let scope;
let actor;
let site;
let policy;
let reservation;
let otherReservation;

async function one(client, sql, args = []) {
  const result = await client.query(sql, args);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}

async function setup() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    scope = await one(
      client,
      "select organization_id,campground_id,id as section_id from public.campground_sections where lifecycle_state='active' order by id limit 1",
    );
    const {
      organization_id: org,
      campground_id: camp,
      section_id: section,
    } = scope;
    actor = (
      await one(
        client,
        "insert into icamp_private.user_accounts(email_normalized,account_type) values($1,'staff') returning id",
        [`build303-${key}@test.invalid`],
      )
    ).id;
    const assignment = await one(
      client,
      "insert into icamp_private.campground_assignments(user_id,organization_id,campground_id) values($1,$2,$3) returning id",
      [actor, org, camp],
    );
    await one(
      client,
      `insert into icamp_private.campground_assignment_roles(assignment_id,role_id)
      select $1,id from icamp_private.roles where role_code='campground_manager' and role_kind='template' returning role_id`,
      [assignment.id],
    );
    const code = `ci303${key.slice(0, 8)}`;
    const map = await one(
      client,
      `insert into icamp_private.campground_map_objects
      (organization_id,campground_id,section_id,object_kind,object_code,display_name)
      values($1,$2,$3,'site',$4,'Build303 isolated site') returning id`,
      [org, camp, section, code],
    );
    site = (
      await one(
        client,
        `insert into public.accommodations
        (organization_id,campground_id,section_id,map_object_id,accommodation_kind,code,display_name)
        values($1,$2,$3,$4,'campsite',$5,'Build303 isolated site') returning id`,
        [org, camp, section, map.id, code],
      )
    ).id;
    await client.query(
      "insert into public.campsites(accommodation_id,organization_id,campground_id) values($1,$2,$3)",
      [site, org, camp],
    );
    const makeReservation = async (arrival, departure) =>
      (
        await one(
          client,
          `insert into public.reservations
          (organization_id,campground_id,accommodation_id,arrival_date,departure_date,status)
          values($1,$2,$3,$4,$5,'confirmed') returning id`,
          [org, camp, site, arrival, departure],
        )
      ).id;
    reservation = await makeReservation("2030-07-10", "2030-07-12");
    otherReservation = await makeReservation("2030-07-13", "2030-07-15");
    policy = (
      await one(
        client,
        `insert into public.garbage_service_policies
        (organization_id,campground_id,stream,service_mode,fee_cents,updated_by_user_id)
        values($1,$2,'garbage','paid_on_demand',500,$3) returning id`,
        [org, camp, actor],
      )
    ).id;
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function asStaff(client) {
  await client.query("begin");
  await client.query("set local role icamp_app");
  await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
}

async function fixture(stay = reservation) {
  const client = await pool.connect();
  const { organization_id: org, campground_id: camp } = scope;
  try {
    await asStaff(client);
    const pickup = await one(
      client,
      `insert into public.garbage_pickup_requests
      (organization_id,campground_id,policy_id,accommodation_id,reservation_id,
       client_request_id,stream,service_mode,fee_cents,created_by_user_id,updated_by_user_id)
      values($1,$2,$3,$4,$5,$6,'garbage','paid_on_demand',500,$7,$7) returning id`,
      [org, camp, policy, site, stay, randomUUID(), actor],
    );
    const tag = await one(
      client,
      `insert into public.garbage_paid_tags
      (organization_id,campground_id,sale_id,tag_code,stream,price_cents,
       receipt_reference,accommodation_id,reservation_id,issued_by_user_id)
      values($1,$2,$3,$4,'garbage',500,'SYNTHETIC-CI-ONLY',$5,$6,$7) returning id`,
      [
        org,
        camp,
        randomUUID(),
        `GT-${randomBytes(12).toString("hex").toUpperCase()}`,
        site,
        stay,
        actor,
      ],
    );
    await client.query("commit");
    return { pickup: pickup.id, tag: tag.id };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function redeem(client, tag, pickup) {
  return one(
    client,
    `update public.garbage_paid_tags set redeemed_pickup_id=$1,
    redeemed_by_user_id=$2,redeemed_at=now() where id=$3 returning id`,
    [pickup, actor, tag],
  );
}

// Observe a real database lock before allowing the winning transaction to commit.
async function collision(first, second, expected) {
  const a = await pool.connect();
  const b = await pool.connect();
  let pending;
  try {
    await asStaff(a);
    await asStaff(b);
    const aPid = (await one(a, "select pg_backend_pid() as pid")).pid;
    const bPid = (await one(b, "select pg_backend_pid() as pid")).pid;
    await first(a);
    pending = second(b).then(
      () => ({ success: true }),
      (error) => ({ success: false, error }),
    );
    let blocked = false;
    for (let i = 0; i < 100; i += 1) {
      const row = await one(
        pool,
        "select $1::int = any(pg_blocking_pids($2::int)) as blocked",
        [aPid, bPid],
      );
      if (row.blocked) {
        blocked = true;
        break;
      }
      await delay(50);
    }
    assert.ok(blocked, "Second session must wait on the first real lock.");
    await a.query("commit");
    const result = await pending;
    assert.equal(result.success, false);
    assert.match(String(result.error.message), expected);
  } finally {
    await a.query("rollback").catch(() => undefined);
    if (pending) await pending;
    await b.query("rollback").catch(() => undefined);
    a.release();
    b.release();
  }
}

try {
  await setup();
  const first = await fixture();
  const second = await fixture();
  const different = await fixture(otherReservation);
  const noStay = await fixture(null);
  const client = await pool.connect();
  try {
    await asStaff(client);
    await client.query("savepoint mismatch");
    await assert.rejects(
      redeem(client, first.tag, different.pickup),
      /Tag and open paid pickup must match stream, site and reservation/u,
    );
    await client.query("rollback to savepoint mismatch");
    await assert.rejects(
      redeem(client, first.tag, noStay.pickup),
      /Tag and open paid pickup must match stream, site and reservation/u,
    );
    await client.query("rollback");
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
  }
  await collision(
    (a) => redeem(a, first.tag, first.pickup),
    (b) => redeem(b, first.tag, second.pickup),
    /Redeemed tag is immutable/u,
  );
  const third = await fixture();
  await collision(
    (a) => redeem(a, second.tag, second.pickup),
    (b) => redeem(b, third.tag, second.pickup),
    /garbage_paid_tags_pickup_once_idx/u,
  );
  await collision(
    (a) =>
      one(
        a,
        `update public.garbage_pickup_requests set state='cancelled',
        row_version=row_version+1,updated_by_user_id=$2 where id=$1 returning id`,
        [third.pickup, actor],
      ),
    (b) => redeem(b, third.tag, third.pickup),
    /Tag and open paid pickup must match stream, site and reservation/u,
  );
  const final = await one(
    pool,
    `select count(*)::int as redeemed from public.garbage_paid_tags
    where id=any($1::uuid[]) and redeemed_at is not null`,
    [[first.tag, second.tag, third.tag, different.tag, noStay.tag]],
  );
  assert.equal(final.redeemed, 2);
  console.log(
    "Build303 real PostgreSQL PASS: scoped reservation mismatches denied, tag and pickup collisions serialized, terminal pickup race denied, exactly two valid redemptions.",
  );
} finally {
  // No deletion, trigger bypass, or cleanup of immutable evidence. The isolated
  // CI PostgreSQL service is destroyed by the runner after this final test.
  await pool.end();
}
