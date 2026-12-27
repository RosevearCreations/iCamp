import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { closeAuthorizationPoolForTests } from "../lib/authz/postgres.mjs";
import { scope293 } from "../lib/build293/folder-import.mjs";
import {
  importOperationalEquipment293 as run,
  readOperationalEquipmentReceipt293 as receipt,
} from "../lib/build293/operational-equipment.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD293_EQUIPMENT_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw new Error("Requires isolated CI PostgreSQL.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
async function one(sql, params = []) {
  const result = await db.query(sql, params);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}
try {
  const key = randomUUID();
  const { id: actor } = await one(
    "insert into icamp_private.user_accounts(email_normalized,account_type) values($1,'staff') returning id",
    [key + "@test.invalid"],
  );

  const { organizationId: org, campgroundId: camp } = scope293;
  await db.query(
    "insert into public.organizations(id,name,slug) values($1,'CI equipment','ci-equipment-293')",
    [org],
  );
  await db.query(
    "insert into public.campgrounds(id,organization_id,name,slug,lifecycle_state) values($1,$2,'CI equipment','camp-rosevear-sample','inactive')",
    [camp, org],
  );
  const session = {
    user: { id: actor, accountType: "staff", mfaRequired: true },
    assuranceLevel: "aal2",
  };
  await assert.rejects(run(session), /authorization required/u);
  const { id: assignment } = await one(
    "insert into icamp_private.campground_assignments(user_id,organization_id,campground_id) values($1,$2,$3) returning id",
    [actor, org, camp],
  );
  await one(
    "insert into icamp_private.campground_assignment_roles(assignment_id,role_id) select $1,id from icamp_private.roles where role_kind='template' and role_code='campground_manager' returning role_id",
    [assignment],
  );
  await assert.rejects(
    run({ ...session, assuranceLevel: "aal1" }),
    /authorization required/u,
  );
  assert.equal((await receipt(session)).complete, false);
  const attempts = await Promise.all([run(session), run(session)]);
  assert.deepEqual(
    attempts.map((a) => a.inserted).sort((a, b) => a - b),
    [0, 48],
  );
  const proof = await receipt(session);
  assert.equal(proof.complete, true);
  assert.equal(proof.matched, 48);
  assert.equal(proof.audited, 48);
  assert.equal(
    (
      await one(
        "select count(*)::int n from icamp_private.audit_events where campground_id=$1 and action_key='equipment.create' and actor_user_id=$2",
        [camp, actor],
      )
    ).n,
    48,
  );
  assert.equal(
    (
      await one("select lifecycle_state from public.campgrounds where id=$1", [
        camp,
      ])
    ).lifecycle_state,
    "inactive",
  );
  console.log(
    "293 PASS 48 private assets and audit receipts, simultaneous import, permission and assurance checks with a synthetic session",
  );
} finally {
  await Promise.all([db.end(), closeAuthorizationPoolForTests()]);
}
