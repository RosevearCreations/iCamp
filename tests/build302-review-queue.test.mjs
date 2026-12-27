import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
test("302 oldest pending reviews have priority before the queue cutoff", () => {
  const queue = readFileSync(
    new URL("../lib/store-cart/postgres.mjs", import.meta.url),
    "utf8",
  )
    .split("export async function listStoreReviewQueue")[1]
    .split("export async function reviewStoreCart")[0];
  assert.equal(queue.match(/getPool\(\)\.query/gu)?.length, 1);
  assert.match(
    queue,
    /order by \(review_state='submitted'\) desc,[^]*?review_requested_at end asc,[^]*?limit 100/u,
  );
  assert.ok(queue.includes("statement_timestamp() at time zone c.timezone"));
  assert.ok(queue.includes("r.guest_user_id=d.guest_user_id"));
  assert.ok(
    queue.includes(
      "l.campground_id=d.campground_id and l.organization_id=d.organization_id",
    ),
  );
});
