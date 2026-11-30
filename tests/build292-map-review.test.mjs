import assert from "node:assert/strict";
import test from "node:test";

import { reviewMap292 } from "../lib/build292/map-review.mjs";
import { createStoredMapPolygon } from "../lib/map-polygons/geometry.mjs";

const version = {
  id: "v1",
  sourceWidth: 1000,
  sourceHeight: 1000,
  readiness: { ready: false },
};
const layers = [{ id: "booking", isEnabled: true }];
const object = (id, polygonId) => ({
  id,
  kind: "site",
  lifecycleState: "active",
  binding: {
    mapImageVersionId: "v1",
    layerId: "booking",
    geometryKind: "polygon",
    polygonId,
  },
});
function polygon(id, x) {
  return {
    id,
    layerId: "booking",
    geometry: createStoredMapPolygon(
      [
        { x, y: 100 },
        { x: x + 100, y: 100 },
        { x: x + 100, y: 200 },
        { x, y: 200 },
      ],
      1000,
      1000,
    ),
  };
}

test("Build 292 detects possible overlapping site boundaries without publishing", () => {
  const result = reviewMap292(
    version,
    [object("site12", "p1"), object("site13", "p2")],
    [polygon("p1", 100), polygon("p2", 150)],
    layers,
  );
  assert.equal(result.overlapCount, 1);
  assert.equal(result.publicationReady, false);
  assert.equal(result.findings[0].otherObjectId, "site13");
});

test("Build 292 flags missing bindings and hidden polygons", () => {
  const result = reviewMap292(
    version,
    [object("site12", "missing"), object("site13", "p2")],
    [{ ...polygon("p2", 300), isHidden: true }],
    layers,
  );
  assert.equal(result.findings.length, 2);
  assert.equal(result.overlapCount, 0);
});

test("Build 292 adjacent boundaries are not overlap candidates", () => {
  const result = reviewMap292(
    version,
    [object("site12", "p1"), object("site13", "p2")],
    [polygon("p1", 100), polygon("p2", 200)],
    layers,
  );
  assert.equal(result.overlapCount, 0);
});
