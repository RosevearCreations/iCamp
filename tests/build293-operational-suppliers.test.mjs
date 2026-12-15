import assert from "node:assert/strict";
import { test } from "node:test";
import { supplierPlan293 } from "../lib/build293/operational-suppliers.mjs";
import { fixtureUuid293 } from "../lib/build293/operational-guests.mjs";

test("approved supplier plan is stable, fictional and contact-disabled", () => {
  const plan = supplierPlan293();
  assert.equal(plan.length, 12);
  assert.equal(new Set(plan.map((row) => row.profile.id)).size, 12);
  assert.deepEqual(plan, supplierPlan293());
  for (const [index, row] of plan.entries()) {
    const id = "CR-T-SUPPLIERS-" + String(index + 1).padStart(4, "0");
    assert.equal(row.fixtureId, id);
    assert.equal(row.profile.id, fixtureUuid293(id));
    assert.equal(row.profile.contactEmail, null);
    assert.equal(row.profile.contactName, null);
    assert.equal(row.profile.contactPhone, null);
    assert.match(row.profile.privateNote, /ordering disabled/);
    assert.match(row.profile.privateNote, /fictional test_only/);
  }
  assert.equal(plan[0].profile.displayName, "Demo Grounds Supply 1");
  assert.equal(plan[11].profile.displayName, "Demo Parts Supply 12");
});
