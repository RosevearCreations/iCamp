import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { sharedExercise } from "../lib/build293/shared-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD293_SHARED_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI PostgreSQL.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL });
const b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  other = randomUUID();
try {
  const approved = {
    review_state: "approved_demo",
    reviewer_employee_id: "staff",
    length_m: 4,
  };
  for (const [section, id, data] of [
    [
      "permit_violations",
      "CR-T-V",
      { evidence_reference: "fictional evidence" },
    ],
    [
      "permit_appeals",
      "CR-T-A",
      {
        violation_id: "CR-T-V",
        decision: "pending_demo",
        submitted_on: "2027-07-17",
      },
    ],
    ["boat_reviews", "CR-T-B1", approved],
    ["boat_reviews", "CR-T-B2", approved],
    ["boat_reviews", "CR-T-B3", { review_state: "pending" }],
    [
      "berth_inventory",
      "CR-T-D",
      {
        berth_code: "DEMO",
        facility_code: "DOCK",
        status: "fictional_available",
        max_length_m: 9,
      },
    ],
    [
      "facility_closures",
      "CR-T-C",
      {
        facility_code: "DOCK",
        start: "2027-08-10",
        end: "2027-08-11",
        status: "planned_demo",
      },
    ],
  ]) {
    await a.query(
      "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
      [id, section, { ...data, id, fictional: true }],
    );
  }
  const appeal = { kind: "appeal", id: "CR-T-A", decision: "upheld" };
  assert.equal(await sharedExercise(a, actor, appeal), "reviewed");
  assert.equal(
    await sharedExercise(b, other, { ...appeal, decision: "overturned" }),
    "already-reviewed",
  );
  await assert.rejects(
    b.query(
      "delete from icamp_private.rosevear_appeal_reviews293 where appeal_id='CR-T-A'",
    ),
    /append-only/,
  );
  const { history } = await sharedExercise(b, other, null);
  assert.equal(history.length, 1);
  assert.equal(history[0].reviewer, actor);
  assert.equal(history[0].audit[0].evidence, "fictional evidence");
  assert.equal(history[0].audit[2].decision, "upheld");
  const stay = {
    kind: "berth",
    boat: "CR-T-B1",
    berth: "CR-T-D",
    arrival: "2027-08-20",
    departure: "2027-08-23",
  };
  assert.equal(
    await sharedExercise(a, actor, { ...stay, boat: "CR-T-B3" }),
    "ineligible",
  );
  assert.equal(
    await sharedExercise(a, actor, { ...stay, arrival: "2027-08-10" }),
    "ineligible",
  );
  await a.query("begin");
  assert.equal(await sharedExercise(a, actor, stay), "reserved");
  const loser = sharedExercise(b, other, {
    ...stay,
    boat: "CR-T-B2",
    arrival: "2027-08-19",
  }).then(
    () => null,
    (error) => error,
  );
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
  assert.equal((await loser)?.code, "23505");
  assert.equal(
    (
      await b.query(
        "select count(*)::int n from icamp_private.rosevear_berth_nights293",
      )
    ).rows[0].n,
    3,
  );
  assert.equal((await sharedExercise(b, other, null)).stays.length, 1);
  assert.equal(
    await sharedExercise(b, other, {
      ...stay,
      boat: "CR-T-B2",
      arrival: stay.departure,
      departure: "2027-08-24",
    }),
    "reserved",
  );
  console.log(
    "293 PASS immutable appeal history, actual berth lock contention, atomic conflict rollback and adjacent stay",
  );
} finally {
  await a.end();
  await b.end();
}
