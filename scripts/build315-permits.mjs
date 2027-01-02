import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { permitsLedger315 } from "../lib/build315/permits-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD315_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const a = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  b = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await b.connect();
const actor = randomUUID(),
  permit = "CR-T-MOBILITY-PERMITS-9901",
  reviewer = "CR-T-EMPLOYEES-9901";
async function f(id, section, payload) {
  await a.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
async function run(c, input) {
  await c.query("begin");
  try {
    const r = await permitsLedger315(c, actor, input);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
try {
  await f(permit, "mobility_permits", {
    review_status: "pending_review",
    application_on: "2027-04-15",
    valid_from: "2027-05-01",
    valid_until: "2027-10-31",
    equipment_type: "golf_cart",
    inspection_evidence: "CI fictional evidence only",
    gate_access: false,
  });
  await f(reviewer, "employees", { role: "manager", status: "active_demo" });
  await f("CR-T-QUALIFICATIONS-9901", "qualifications", {
    employee_id: reviewer,
    status: "simulated_approved",
    expires_on: "2027-04-30",
  });
  const approve = {
    requestId: randomUUID(),
    permitId: permit,
    reviewerId: reviewer,
    decision: "approved_demo",
    reviewDate: "2027-04-30",
    reason: "Fictional review only",
  };
  assert.equal(
    await run(a, { ...approve, reviewDate: "2027-05-01" }),
    "review_required",
  );
  assert.equal(
    await run(a, { ...approve, reviewDate: "2027-04-14" }),
    "invalid",
  );
  await a.query("begin");
  assert.equal(await permitsLedger315(a, actor, approve), "recorded");
  const contender = run(b, {
    ...approve,
    requestId: randomUUID(),
    decision: "denied",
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
  assert.equal(await contender, "invalid_transition");
  assert.equal(await run(a, approve), "replayed");
  assert.equal(
    await run(a, {
      ...approve,
      requestId: randomUUID(),
      decision: "revoked",
      reviewDate: "2027-06-01",
    }),
    "recorded",
  );
  const s = await run(a, null);
  assert.equal(s.permits.find((p) => p.id === permit).state, "revoked");
  assert.ok(s.recent.every((r) => !r.gate_access));
  await assert.rejects(
    a.query(
      "delete from icamp_private.rosevear_mobility_reviews315 where request_id=$1",
      [approve.requestId],
    ),
    /append-only/,
  );
  console.log(
    "315 PASS qualified fictional approval, expired reviewer denial, exact replay, concurrent decision, revocation and no gate access",
  );
} finally {
  await a.end();
  await b.end();
}
