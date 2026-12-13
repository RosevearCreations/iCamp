import assert from "node:assert/strict";
import { test } from "node:test";

import { cancelEventAndRequests305 } from "../lib/recreation-events/cancellation305.mjs";

const input = {
  actorUserId: "staff",
  actorSessionId: "session",
  campgroundId: "camp",
  eventId: "event",
  expectedRowVersion: 3,
  reason: "Weather closure of activity field",
};
const event = {
  id: "event",
  organization_id: "org",
  campground_id: "camp",
  status: "scheduled",
  row_version: 3,
};
const requests = [
  { id: "one", status: "pending", party_size: 2 },
  { id: "two", status: "reviewed", party_size: 3 },
];
function fixture(results) {
  const queries = [];
  const audits = [];
  const client = {
    async query(sql, args) {
      queries.push({ sql, args });
      assert.ok(results.length, "unexpected write or read");
      return results.shift();
    },
  };
  return {
    client,
    queries,
    audits,
    audit: async (_, record) => audits.push(record),
  };
}
const rows = (...values) => ({ rowCount: values.length, rows: values });

test("305C releases both active states and audits each request and event", async () => {
  const f = fixture([
    rows(),
    rows(event),
    rows(...requests),
    rows({}),
    rows({}),
    rows({}),
  ]);
  const result = await cancelEventAndRequests305(f.client, input, f.audit);
  assert.deepEqual(result, {
    eventId: "event",
    releasedRequests: 2,
    releasedPlaces: 5,
    reused: false,
  });
  assert.match(f.queries[0].sql, /pg_advisory_xact_lock/u);
  assert.match(f.queries[1].sql, /campground_id=\$2 for update/u);
  assert.match(f.queries[2].sql, /status in \('pending','reviewed'\)/u);
  assert.match(f.queries[5].sql, /accepting_requests=false/u);
  assert.equal(f.audits.length, 3);
  assert.ok(
    f.audits.every(
      (entry) => entry.campgroundId === "camp" && entry.reason === input.reason,
    ),
  );
  assert.deepEqual(
    f.audits.slice(0, 2).map((entry) => entry.subjectId),
    ["one", "two"],
  );
  assert.equal(f.audits[2].afterState.releasedPlaces, 5);
});

test("305C cancelled retry makes no mutations or duplicate audits", async () => {
  const f = fixture([rows(), rows({ ...event, status: "cancelled" }), rows()]);
  assert.equal(
    (await cancelEventAndRequests305(f.client, input, f.audit)).reused,
    true,
  );
  assert.equal(f.queries.length, 3);
  assert.equal(f.audits.length, 0);
});

test("305C fails closed for missing event, stale version and invalid reason", async () => {
  for (const [results, pattern] of [
    [[rows(), rows()], /not found/u],
    [[rows(), rows({ ...event, row_version: 4 })], /Event changed/u],
    [
      [
        rows(),
        rows({ ...event, status: "cancelled" }),
        rows({ id: "unresolved" }),
      ],
      /reconciliation/u,
    ],
  ]) {
    const f = fixture(results);
    await assert.rejects(
      cancelEventAndRequests305(f.client, input, f.audit),
      pattern,
    );
    assert.equal(f.audits.length, 0);
  }
  const f = fixture([]);
  await assert.rejects(
    cancelEventAndRequests305(f.client, { ...input, reason: "short" }, f.audit),
    /reason/u,
  );
  assert.equal(f.queries.length, 0);
});
