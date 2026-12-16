import assert from "node:assert/strict";
import { test } from "node:test";
import {
  equipmentPlan293,
  reconcileEquipment293,
} from "../lib/build293/operational-equipment-plan.mjs";
import { fixtureUuid293 } from "../lib/build293/fixture-identity.mjs";

function nativeRow(row) {
  return {
    id: row.id,
    asset_class: "equipment",
    lifecycle_state: "active",
    code: row.code,
    display_name: row.displayName,
    operating_state: row.operatingState,
    notes: row.notes,
    section_id: null,
    map_object_id: null,
    equipment_type: row.equipmentType,
    make: row.make,
    model: null,
    serial_number: row.serialNumber,
    ownership_type: "other",
    meter_kind: "hours",
    meter_value: row.meterValue.toFixed(2),
    storage_location: null,
  };
}

test("exact 48 fictional fleet profiles preserve codes, states and source values", () => {
  const plan = equipmentPlan293();
  assert.deepEqual(plan, equipmentPlan293());
  assert.equal(plan.length, 48);
  assert.equal(new Set(plan.map((row) => row.id)).size, 48);
  assert.equal(new Set(plan.map((row) => row.code)).size, 48);
  assert.equal(new Set(plan.map((row) => row.serialNumber)).size, 48);
  assert.equal(
    plan.filter((row) => row.operatingState === "unavailable").length,
    5,
  );
  assert.equal(
    plan.filter((row) => row.operatingState === "operational").length,
    43,
  );
  assert.equal(plan[0].fixtureId, "CR-T-EQUIPMENT-0001");
  assert.equal(plan[0].id, fixtureUuid293(plan[0].fixtureId));
  assert.equal(plan[0].code, "DEMO-EQ-001");
  assert.equal(plan[0].equipmentType, "cart");
  assert.equal(plan[0].meterValue, 100);
  assert.equal(plan[1].equipmentType, "mower");
  assert.equal(plan[2].equipmentType, "tractor");
  for (const row of plan) {
    assert.match(row.notes, /fictional test_only/u);
    assert.match(row.notes, /No real equipment assignment/u);
    assert.match(row.serialNumber, /^NOT-REAL-/u);
  }
});

test("empty, partial and exact native records reconcile without duplicates", () => {
  const plan = equipmentPlan293();
  assert.deepEqual(reconcileEquipment293([], plan), plan);
  assert.deepEqual(
    reconcileEquipment293(plan.slice(0, 12).map(nativeRow), plan),
    plan.slice(12),
  );
  assert.deepEqual(reconcileEquipment293(plan.map(nativeRow), plan), []);
});

test("case-insensitive code or serial collision and changed records fail closed", () => {
  const plan = equipmentPlan293();
  const first = nativeRow(plan[0]);
  for (const row of [
    { ...first, id: "other", code: first.code.toLowerCase() },
    {
      ...first,
      id: "other",
      code: "OTHER",
      serial_number: first.serial_number.toLowerCase(),
    },
    { ...first, operating_state: "operational" },
    { ...first, equipment_type: null },
    { ...first, meter_value: null },
    { ...first, notes: "changed" },
    { ...first, map_object_id: "unexpected" },
  ]) {
    assert.throws(
      () => reconcileEquipment293([row], plan),
      /requires reconciliation/u,
    );
  }
});
