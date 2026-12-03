import assert from "node:assert/strict";
import test from "node:test";

import { facilityMapKind293 } from "../lib/build293/catalogue-import.mjs";

test("facility map types match the operational asset shape constraint", () => {
  for (const type of ["pool", "washroom", "gate", "dock", "building"]) {
    assert.equal(facilityMapKind293(type), type);
  }
  assert.equal(facilityMapKind293("hall"), "building");
  for (const type of [
    "beach",
    "launch",
    "parking",
    "playground",
    "water_park",
    "sports_field",
    "garbage_area",
    "other",
  ]) {
    assert.equal(facilityMapKind293(type), "asset");
  }
});
