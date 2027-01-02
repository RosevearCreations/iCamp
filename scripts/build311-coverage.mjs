import assert from "node:assert/strict";
import pg from "pg";
import { coverageSummary311 } from "../lib/build311/coverage-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD311_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw Error("Requires isolated CI database.");
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
async function f(id, section, payload) {
  await c.query(
    "insert into icamp_private.camp_rosevear_operations293(organization_id,campground_id,fixture_id,section,source_name,payload) values('a8500000-0000-4000-8000-000000000001','a8500000-0000-4000-8000-000000000002',$1,$2,'CR-OPS-300-V1',$3)",
    [id, section, { ...payload, id, fictional: true }],
  );
}
try {
  const crew = "CR-T-CREWS-9501";
  await f(crew, "crews", { name: "CI crew", status: "active_demo" });
  for (const [n, status, expires] of [
    [9501, "simulated_approved", "2027-05-01"],
    [9502, "simulated_approved", "2027-04-30"],
    [9503, "review_required", "2027-06-01"],
    [9504, "simulated_approved", "2027-06-01"],
  ]) {
    const employee = "CR-T-EMPLOYEES-" + n;
    await f(employee, "employees", {
      crew_id: crew,
      status: "active_demo",
      role: "CI staff",
    });
    await f("CR-T-QUALIFICATIONS-" + n, "qualifications", {
      employee_id: employee,
      status,
      expires_on: expires,
      qualification: "CI readiness",
    });
    await f("CR-T-SHIFTS-" + n, "shifts", {
      employee_id: employee,
      crew_id: crew,
      date: "2027-05-01",
      start_local: "08:00",
      end_local: "16:00",
      status: "planned_demo",
    });
  }
  await f("CR-T-SHIFTS-9505", "shifts", {
    employee_id: "CR-T-EMPLOYEES-9504",
    crew_id: crew,
    date: "2027-05-01",
    start_local: "15:00",
    end_local: "17:00",
    status: "planned_demo",
  });
  const s = await coverageSummary311(c);
  const shifts = s.shifts.filter((x) => x.crew === crew);
  assert.equal(shifts.length, 5);
  assert.deepEqual(
    shifts.map((s) => s.reasons),
    [
      [],
      ["Qualification expired or invalid on shift date"],
      ["Qualification requires review"],
      ["Overlapping planned shifts"],
      ["Overlapping planned shifts"],
    ],
  );
  const g = s.groups.find((x) => x.crew === crew);
  assert.deepEqual([g.planned, g.eligible, g.blocked], [5, 1, 4]);
  console.log(
    "311 PASS expiry on shift date, review, overlapping coverage, exact expiry boundary and coverage totals",
  );
} finally {
  await c.end();
}
