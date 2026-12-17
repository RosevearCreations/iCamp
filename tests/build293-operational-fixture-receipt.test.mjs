import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fixtureReceipt293 } from "../lib/build293/fixture-receipt-plan.mjs";
import { equipmentPlan293 } from "../lib/build293/operational-equipment-plan.mjs";

const plan = equipmentPlan293().map(({ id, fixtureId }) => ({
  id,
  fixtureId,
}));
const audit = ({ id, fixtureId }) => ({
  subject_id: id,
  fixture_id: fixtureId,
  fictional: true,
  outcome: "succeeded",
});

test("empty and partial imports are pending, exact native and audit matches complete", () => {
  assert.deepEqual(
    fixtureReceipt293(
      plan,
      plan.map((row) => row.id),
      [],
    ),
    {
      expected: 48,
      matched: 0,
      audited: 0,
      complete: false,
      requiresReview: false,
    },
  );
  assert.deepEqual(
    fixtureReceipt293(
      plan,
      plan.slice(1).map((row) => row.id),
      [audit(plan[0])],
    ),
    {
      expected: 48,
      matched: 1,
      audited: 1,
      complete: false,
      requiresReview: false,
    },
  );
  assert.deepEqual(fixtureReceipt293(plan, [], plan.map(audit)), {
    expected: 48,
    matched: 48,
    audited: 48,
    complete: true,
    requiresReview: false,
  });
});

test("receipt rejects missing, duplicate, non-fictional and misbound evidence", () => {
  const exact = plan.map(audit);
  for (const evidence of [
    exact.slice(1),
    [...exact, exact[0]],
    [{ ...exact[0], fixture_id: plan[1].fixtureId }, ...exact.slice(1)],
    [{ ...exact[0], fictional: false }, ...exact.slice(1)],
    [{ ...exact[0], outcome: "failed" }, ...exact.slice(1)],
  ]) {
    const receipt = fixtureReceipt293(plan, [], evidence);
    assert.equal(receipt.complete, false);
    assert.equal(receipt.requiresReview, true);
  }
  assert.equal(
    fixtureReceipt293(plan, [plan[0].id], exact).requiresReview,
    true,
  );
});

test("import page never treats URL query parameters as equipment or supplier success", () => {
  const page = readFileSync(
    new URL(
      "../app/workspaces/management/campgrounds/camp-rosevear-import/page.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.doesNotMatch(page, /params\.(equipment|suppliers) === "imported"/u);
  assert.match(page, /equipmentReceipt\?\.complete/u);
  assert.match(page, /supplierReceipt\?\.complete/u);
  assert.match(page, /equipmentReceipt\.requiresReview/u);
  assert.match(page, /supplierReceipt\.requiresReview/u);
});
