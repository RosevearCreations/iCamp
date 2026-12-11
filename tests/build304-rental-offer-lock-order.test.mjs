import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("304A supervised session takes the exclusive offer lock before insert", () => {
  const source = read("lib/rental-planner/sessions263-postgres.mjs");
  const plan = source.slice(
    source.indexOf("export async function planSupervisedSession263"),
    source.indexOf("export async function cancelSupervisedSession263"),
  );
  const lock = plan.indexOf("for update of o");
  const insert = plan.indexOf("insert into icamp_private.rental_sessions263");
  assert.ok(lock >= 0 && lock < insert);
  assert.doesNotMatch(plan, /for share/iu);
  assert.match(plan, /o\.campground_id=\$2/u);
});

test("304A keeps the existing database offer locks and bidirectional guards", () => {
  const sessions = read(
    "database/migrations/0239_build263_supervised_rental_sessions.sql",
  );
  const allocations = read(
    "database/migrations/0240_build264_rental_allocation_pilot.sql",
  );
  assert.match(sessions, /for update of o;/iu);
  assert.match(allocations, /for update of o;/iu);
  assert.match(allocations, /rental_session264_reservation_guard/u);
  assert.match(
    allocations,
    /s\.planned_day between new\.start_date and new\.end_date/u,
  );
});
