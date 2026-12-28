import { checkSections293 } from "../lib/build293/operation-counts.mjs";
// Run with the verified extracted archive directory. Output is private SQL.
// Dry run rolls back. Rebuild with --apply only for the inactive sample tenant.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fixtureUuid293 } from "../lib/build293/fixture-identity.mjs";
import { equipmentPlan293 } from "../lib/build293/operational-equipment-plan.mjs";
const read = (path, digest) => {
  const bytes = readFileSync(path);
  if (createHash("sha256").update(bytes).digest("hex") !== digest)
    throw Error("Fixture source mismatch");
  return JSON.parse(bytes);
};
const source = read(
  join(process.argv[2], "dataset.json"),
  "37b56479eaf49f3be0a0d9303f67f66c53bf501f76251ccb509eb630eec1546e",
);
const relations = read(
  join(process.argv[2], "relationships.json"),
  "84a7bbe12bb267084351d49529365102aa120a7d2fb2635a01fab84177021dbb",
);
const supplement = read(
  "database/fixtures/camp_rosevear_304_305_supplement.json",
  "eff735747341828a83609aa02ef85cbfe6c63d56958a6da90d3f94b025588e79",
);
for (const { table, column, target, optional } of relations) {
  const ids = new Set(source[target].map((row) => row.id));
  for (const row of source[table])
    if (!ids.has(row[column]) && (!optional || row[column]))
      throw Error("Broken reference " + column);
}
const extra = {
  vendor_contract_plans: source.suppliers.map((s, i) => ({
    id: "CR-T-SERVICE-PLAN-" + (i + 1),
    supplier_id: s.id,
    starts: "2027-05-01",
    ends: "2027-10-31",
    terms_days: s.terms_days,
    state: "draft_simulation",
    ordering_enabled: false,
    fictional: true,
  })),
  maintenance_schedules: source.equipment.map((e, i) => ({
    id: "CR-T-SCHEDULE-" + (i + 1),
    equipment_id: e.id,
    next_service_on: e.next_service_on,
    interval_days: 90,
    dispatch: false,
    fictional: true,
  })),
  recurring_stays: Array.from({ length: 12 }, (_, i) => {
    const n = Math.floor(i / 3),
      month = 6 + (i % 3);
    return {
      id: "CR-T-REPEAT-" + (i + 1),
      series: "CR-T-SERIES-" + (n + 1),
      site_code: String(325 + n),
      guest_id: source.guests[72 + n].id,
      arrival: "2027-0" + month + "-15",
      departure_exclusive: "2027-0" + month + "-17",
      status: "confirmed",
      fictional: true,
    };
  }),
};
const sets = {
  "CR-OPS-300-V1": source,
  "CR-OPS-304-305-V1": supplement.tables,
  "CR-OPS-293-EXTRA-V1": extra,
};
checkSections293(sets);
const keys = Object.fromEntries(
  [
    ...source.guests,
    ...source.guest_vehicle_profiles,
    ...source.suppliers,
    ...source.bookings,
    ...extra.recurring_stays,
    ...supplement.tables.recreation_events,
    ...supplement.tables.store_stock_examples,
  ].map((r) => [r.id, fixtureUuid293(r.id)]),
);
const json = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb";
const sql = readFileSync("database/fixtures/build293-operations.sql", "utf8")
  .replace("@@SETS@@", () => json(sets))
  .replace("@@KEYS@@", () => json(keys))
  .replace("@@EQUIPMENT@@", () => json(equipmentPlan293()));
process.stdout.write(
  "begin;\nset local standard_conforming_strings=on;\n" +
    sql +
    (process.argv[3] === "--apply" ? "commit;" : "rollback;"),
);
