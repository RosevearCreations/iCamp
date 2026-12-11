import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalMapPoint293 } from "../lib/build293/canonical-map.mjs";

test("canonical map shares a single coordinate extent", () => {
  assert.deepEqual(
    canonicalMapPoint293([0.5, 0.25], 1700, 1220, true),
    [850, 305],
  );
  assert.deepEqual(canonicalMapPoint293([850, 305], 1700, 1220), [850, 305]);
  for (const bad of [
    [-1, 0],
    [1701, 1],
    [NaN, 0],
    [0, 1221],
  ]) {
    assert.throws(() => canonicalMapPoint293(bad, 1700, 1220));
  }
});
