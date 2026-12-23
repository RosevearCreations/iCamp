import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  resolvePilotReplay304,
  resolveRentalAllocationReplay304,
} from "../lib/rental-planner/allocations264.mjs";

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

test("304 pilot retry requires the same independent reviewer and all evidence", () => {
  const input = {
    outcome: "hold",
    originalEvidenceReference: "synthetic-304",
    supervisionWelfareCheck:
      "Synthetic assessment awaiting a second supervisor.",
  };
  const row = {
    id: "review",
    reviewer_user_id: "staff",
    outcome: input.outcome,
    original_evidence_reference: input.originalEvidenceReference,
    supervision_welfare_check: input.supervisionWelfareCheck,
  };
  assert.equal(resolvePilotReplay304(row, input, "staff"), row.id);
  assert.throws(
    () => resolvePilotReplay304(row, input, "other"),
    /different reviewer/u,
  );
  for (const field of Object.keys(input)) {
    assert.throws(
      () =>
        resolvePilotReplay304(row, { ...input, [field]: "changed" }, "staff"),
      /evidence/u,
    );
  }
  const source = readFileSync(
    new URL(
      "../lib/rental-planner/allocations264-postgres.mjs",
      import.meta.url,
    ),
    "utf8",
  );
  const pilot = source.slice(
    source.indexOf("export async function recordSupervisedPilotReview264"),
  );
  assert.match(
    pilot,
    /requireManager.*true\).*s.status='planned'.*s.planned_by_user_id<>\$3.*for update of s.*where session_id=\$1 and campground_id=\$2 and organization_id=\$3.*return resolvePilotReplay304.*insert into.*appendAuditEvent/su,
  );
});
