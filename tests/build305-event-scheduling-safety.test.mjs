import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { assertRecreationScheduleChange } from "../lib/recreation-events/core.mjs";

const event = {
  eventDate: "2027-07-10",
  startTime: "10:00",
  endTime: "11:00",
  locationName: "Activity hall",
  status: "scheduled",
  requiresRegistration: true,
  capacityPlaces: 12,
};

test("305A protects active requests against schedule or cancellation changes", () => {
  for (const change of [
    { eventDate: "2027-07-11" },
    { startTime: "10:30" },
    { endTime: "12:00" },
    { locationName: "Other hall" },
    { status: "cancelled" },
    { requiresRegistration: false },
  ]) {
    assert.throws(
      () => assertRecreationScheduleChange(event, { ...event, ...change }, 2),
      /Resolve active event requests/u,
    );
    assert.doesNotThrow(() =>
      assertRecreationScheduleChange(event, { ...event, ...change }, 0),
    );
  }
  assert.throws(
    () =>
      assertRecreationScheduleChange(event, { ...event, capacityPlaces: 1 }, 2),
    /Capacity cannot fall/u,
  );
  assert.doesNotThrow(() =>
    assertRecreationScheduleChange(event, { ...event, capacityPlaces: 2 }, 2),
  );
});

test("305A event writes serialize and check tenant-scoped venue overlap", () => {
  const source = readFileSync(
    new URL("../lib/recreation-events/postgres.mjs", import.meta.url),
    "utf8",
  );
  const save = source.slice(
    source.indexOf("export async function saveRecreationEvent"),
    source.indexOf("export async function listGuestRecreationStays"),
  );
  const lock = save.indexOf("pg_advisory_xact_lock");
  const rowLock = save.indexOf("for update");
  const overlap = save.indexOf("and start_time < $6::time");
  const write = save.indexOf("const saved = before");
  assert.ok(
    lock >= 0 && lock < rowLock && rowLock < overlap && overlap < write,
  );
  assert.match(save, /organization_id=\$1 and campground_id=\$2/u);
  assert.match(save, /status='scheduled'/u);
  assert.match(save, /end_time > \$5::time/u);
  assert.match(save, /id <> \$7::uuid/u);
  assert.match(save, /normalized\.status === "scheduled"/u);
});
