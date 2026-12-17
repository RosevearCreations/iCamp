import source from "../../database/fixtures/camp_rosevear_operational_equipment.json" with { type: "json" };
import { fixtureUuid293 } from "./fixture-identity.mjs";

export const equipmentSourceSha293 = source.archiveSha256;

const equipmentTypes = {
  "Utility cart": "cart",
  "Ride-on mower": "mower",
  Tractor: "tractor",
  "Pressure washer": "power_equipment",
  "Water pump": "power_equipment",
  Generator: "power_equipment",
  "Cleaning cart": "cart",
  "Rescue practice kit": "other",
  "Gate simulator": "other",
  "POS test terminal": "other",
  "Lawn trimmer": "power_equipment",
  "Snow blower": "power_equipment",
};

export function equipmentPlan293() {
  const plan = source.equipment.map((row) => {
    const type = equipmentTypes[row.name];
    if (
      row.fictional !== "True" ||
      !type ||
      !["available", "out_of_service"].includes(row.state)
    )
      throw new Error("Invalid fictional equipment source.");
    return {
      fixtureId: row.id,
      id: fixtureUuid293(row.id),
      code: row.asset_code,
      displayName: row.name,
      equipmentType: type,
      operatingState: row.state === "available" ? "operational" : "unavailable",
      make: row.manufacturer,
      serialNumber: row.serial,
      meterValue: Number(row.meter_hours),
      notes:
        `CR-OPS-300-V1 ${row.id}; fictional test_only; ` +
        `source crew ${row.crew_id}; commissioned ${row.commissioned_on}; ` +
        `purchase cents ${row.purchase_cents} (sample only); ` +
        `next service ${row.next_service_on}; source state ${row.state}. ` +
        "No real equipment assignment, purchase or operation.",
    };
  });
  if (
    plan.length !== 48 ||
    new Set(plan.map((row) => row.id)).size !== 48 ||
    new Set(plan.map((row) => row.code.toLowerCase())).size !== 48 ||
    new Set(plan.map((row) => row.serialNumber.toLowerCase())).size !== 48 ||
    plan.some(
      (row) => !Number.isSafeInteger(row.meterValue) || row.meterValue < 0,
    )
  )
    throw new Error("Incomplete or duplicate fictional equipment source.");
  return plan;
}

function matches(row, expected) {
  return (
    row.asset_class === "equipment" &&
    row.lifecycle_state === "active" &&
    row.code === expected.code &&
    row.display_name === expected.displayName &&
    row.operating_state === expected.operatingState &&
    row.notes === expected.notes &&
    row.section_id === null &&
    row.map_object_id === null &&
    row.equipment_type === expected.equipmentType &&
    row.make === expected.make &&
    row.model === null &&
    row.serial_number === expected.serialNumber &&
    row.ownership_type === "other" &&
    row.meter_kind === "hours" &&
    row.meter_value !== null &&
    Number(row.meter_value) === expected.meterValue &&
    row.storage_location === null
  );
}

export function reconcileEquipment293(existing, plan = equipmentPlan293()) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const pending = [];
  for (const expected of plan) {
    const row = byId.get(expected.id);
    const collision = existing.some(
      (item) =>
        item.id !== expected.id &&
        (item.code.toLowerCase() === expected.code.toLowerCase() ||
          item.serial_number?.toLowerCase() ===
            expected.serialNumber.toLowerCase()),
    );
    if (collision || (row && !matches(row, expected)))
      throw new Error(
        "Existing equipment requires reconciliation; no overwrite.",
      );
    if (!row) pending.push(expected);
  }
  return pending;
}
