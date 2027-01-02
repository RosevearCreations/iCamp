import assert from "node:assert/strict";
import pg from "pg";
import { facilityReadiness312 } from "../lib/build312/facility-ledger.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD312_ACK !== "ISOLATED_DB_ONLY" ||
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
  const facility = "CI-9601",
    t = (h) => "2027-08-10T" + h + ":00-04:00";
  await f("CR-T-FACILITY-REFERENCE-9601", "facility_reference", {
    facility_code: facility,
    name: "CI facility",
    kind: "sample",
  });
  await f("CR-T-FACILITY-CLOSURES-9601", "facility_closures", {
    facility_code: facility,
    start: t("09:00"),
    end: t("11:00"),
    status: "planned_demo",
    physical_command: false,
    reason: "CI",
  });
  await f("CR-T-FACILITY-RESERVATIONS-9601", "facility_reservations", {
    facility_code: facility,
    start_at: t("13:00"),
    end_at: t("15:00"),
    state: "reserved_demo",
  });
  await f("CR-T-FACILITY-RESERVATIONS-9602", "facility_reservations", {
    facility_code: facility,
    start_at: t("16:00"),
    end_at: t("17:00"),
    state: "cancelled_demo",
  });
  const check = (start, end, accessible = "no") =>
    facilityReadiness312(c, {
      facility,
      start: t(start),
      end: t(end),
      accessible,
    });
  assert.equal((await check("10:00", "12:00")).status, "blocked");
  assert.equal((await check("11:00", "13:00")).status, "eligible_demo");
  assert.equal((await check("14:00", "15:00")).status, "blocked");
  assert.equal((await check("16:00", "17:00")).status, "eligible_demo");
  assert.equal((await check("11:00", "12:00", "yes")).status, "blocked");
  assert.equal((await check("24:00", "25:00")).status, "invalid");
  assert.equal((await check("11:00", "10:00")).status, "invalid");
  console.log(
    "312 PASS closure overlaps, half-open boundaries, reserved/cancelled intervals, unverified accessibility and invalid times",
  );
} finally {
  await c.end();
}
