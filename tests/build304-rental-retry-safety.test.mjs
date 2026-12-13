import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { resolveRentalAllocationReplay304 } from "../lib/rental-planner/allocations264.mjs";

test("304C identical allocation retry reuses only the original evidence", () => {
  const normalized = { staffSafetyReview: "Original staff collection review." };
  const existing = {
    id: "original-allocation",
    status: "reserved_for_staff_collection",
    staff_safety_review: normalized.staffSafetyReview,
  };
  assert.equal(
    resolveRentalAllocationReplay304(existing, normalized),
    existing.id,
  );
  assert.throws(
    () =>
      resolveRentalAllocationReplay304(existing, {
        staffSafetyReview: "Changed review cannot replace original.",
      }),
    /match the original/u,
  );
  assert.throws(
    () =>
      resolveRentalAllocationReplay304(
        { ...existing, status: "cancelled" },
        normalized,
      ),
    /cannot be silently reactivated/u,
  );
});

test("304C cancellation retries return before mutation or audit append", () => {
  for (const [file, marker, replay] of [
    [
      "allocations264-postgres.mjs",
      "export async function cancelRentalAsset264",
      'if (record.status === "cancelled") return record.id;',
    ],
    [
      "sessions263-postgres.mjs",
      "export async function cancelSupervisedSession263",
      'if (original.rows[0].status === "cancelled") return sessionId;',
    ],
  ]) {
    const source = readFileSync(
      new URL("../lib/rental-planner/" + file, import.meta.url),
      "utf8",
    );
    const cancellation = source.slice(source.indexOf(marker));
    const lock = cancellation.indexOf("for update");
    const retry = cancellation.indexOf(replay);
    const mutation = cancellation.indexOf("update icamp_private.");
    const audit = cancellation.indexOf("await appendAuditEvent");
    assert.ok(
      lock >= 0 && lock < retry && retry < mutation && mutation < audit,
    );
    assert.match(cancellation, /campground_id=\$2/u);
  }
});
