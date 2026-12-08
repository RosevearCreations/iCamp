import assert from "node:assert/strict";
import test from "node:test";
import {
  projectBlueprintPoint293,
  projectBlueprintPolygon293,
} from "../lib/build293/map-projection.mjs";

test("normalized source coordinates scale to the original overhead image", () => {
  assert.deepEqual(projectBlueprintPoint293([0.5, 0.5]), { x: 1275, y: 915 });
  assert.throws(() => projectBlueprintPoint293([1.01, 0]));
  assert.throws(() => projectBlueprintPoint293(["0.5", 0.5]));
});

test("private projection preserves a valid polygon and rejects crossing edges", () => {
  const polygon = projectBlueprintPolygon293([
    [0.1, 0.1],
    [0.2, 0.1],
    [0.2, 0.2],
    [0.1, 0.2],
  ]);
  assert.equal(polygon.vertices.length, 4);
  assert.throws(() =>
    projectBlueprintPolygon293([
      [0.1, 0.1],
      [0.2, 0.2],
      [0.1, 0.2],
      [0.2, 0.1],
    ]),
  );
});
