import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import pg from "pg";
import { verifyArrivalJourney } from "./build294-arrival-journey.mjs";

import { closeAuthorizationPoolForTests } from "../lib/authz/postgres.mjs";
import {
  cancelRecreationEvent305,
  closeRecreationPoolForTests,
  saveRecreationEvent,
} from "../lib/recreation-events/postgres.mjs";

if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD305_SCHEDULING_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw new Error("Build305 scheduling requires the isolated CI database.");

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const key = randomUUID();
  const {
    rows: [camp],
  } = await db.query(
    `select id,organization_id,((statement_timestamp() at time zone timezone)::date+2)::text as day
     from public.campgrounds where lifecycle_state='active' order by id limit 1`,
  );
  assert.ok(camp);
  const {
    rows: [actor],
  } = await db.query(
    "insert into icamp_private.user_accounts(email_normalized,account_type) values($1,'staff') returning id",
    [`build305-${key}@test.invalid`],
  );
  const {
    rows: [assignment],
  } = await db.query(
    "insert into icamp_private.campground_assignments(user_id,organization_id,campground_id) values($1,$2,$3) returning id",
    [actor.id, camp.organization_id, camp.id],
  );
  const create = {
    actorUserId: actor.id,
    campgroundId: camp.id,
    expectedRowVersion: 0,
    input: {
      title: "Synthetic nature walk",
      description: "Isolated test of staff event scheduling.",
      locationName: "CI meadow " + key,
      category: "nature",
      eventDate: camp.day,
      startTime: "09:00",
      endTime: "10:00",
      status: "scheduled",
      isPublished: true,
    },
  };
  await assert.rejects(saveRecreationEvent(create), /permission is required/u);
  const role = await db.query(
    `insert into icamp_private.campground_assignment_roles(assignment_id,role_id)
     select $1,r.id from icamp_private.roles r
     join icamp_private.role_permissions p on p.role_id=r.id
     where r.role_kind='template' and r.lifecycle_state='active' and p.permission_key='event.manage'
     order by (r.role_code='campground_manager') desc, r.id limit 1`,
    [assignment.id],
  );
  assert.equal(role.rowCount, 1);
  const attempts = await Promise.allSettled([
    saveRecreationEvent(create),
    saveRecreationEvent(create),
  ]);
  const wins = attempts.filter((r) => r.status === "fulfilled");
  assert.equal(
    wins.length,
    1,
    attempts.map((r) => r.reason?.message).join(" / "),
  );
  assert.match(
    attempts.find((r) => r.status === "rejected").reason.message,
    /overlapping event/u,
  );
  const eventId = wins[0].value;
  const read = async () =>
    (
      await db.query(
        "select status,row_version,title from icamp_private.campground_recreation_events where id=$1 and campground_id=$2",
        [eventId, camp.id],
      )
    ).rows[0];
  const edit = {
    ...create,
    eventId,
    expectedRowVersion: Number((await read()).row_version),
    input: { ...create.input, title: "Revised synthetic walk" },
  };
  assert.equal(await saveRecreationEvent(edit), eventId);
  assert.equal((await read()).title, edit.input.title);
  await assert.rejects(saveRecreationEvent(edit), /Event changed/u);
  const current = {
    ...edit,
    expectedRowVersion: Number((await read()).row_version),
  };
  await assert.rejects(
    saveRecreationEvent({
      ...current,
      input: { ...edit.input, status: "cancelled" },
    }),
    /cancellation form/u,
  );
  await verifyArrivalJourney(db, camp, actor.id, create);
  const cancel = { ...current, reason: "Synthetic weather closure" };
  const results = await Promise.all([
    cancelRecreationEvent305(cancel),
    cancelRecreationEvent305(cancel),
  ]);
  assert.equal(results.filter((r) => r.reused).length, 1);
  assert.equal((await read()).status, "cancelled");
  await assert.rejects(
    saveRecreationEvent({
      ...current,
      expectedRowVersion: Number((await read()).row_version),
    }),
    /reopening/u,
  );
  const audit = await db.query(
    `select action_key from icamp_private.audit_events
      where subject_id=$1 and actor_user_id=$2 and campground_id=$3 and subject_type='recreation.event' and outcome='succeeded'`,
    [eventId, actor.id, camp.id],
  );
  assert.deepEqual(audit.rows.map((row) => row.action_key).sort(), [
    "recreation.event.create",
    "recreation.event.update",
    "recreation.event.update",
  ]);
  console.log(
    "Build305 PASS: scoped staff access, one venue winner, versioned edit, confirmed cancellation path and three audit entries.",
  );
} finally {
  await Promise.all([
    db.end(),
    closeAuthorizationPoolForTests(),
    closeRecreationPoolForTests(),
  ]);
}
