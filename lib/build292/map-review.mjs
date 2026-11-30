import {
  polygonBounds,
  validateStoredMapPolygon,
} from "../map-polygons/geometry.mjs";

/** Review only the authorized records of this exact image version. */
export function reviewMap292(version, objects, polygons, layers) {
  const layerById = new Map(layers.map((layer) => [layer.id, layer]));
  const polygonById = new Map(polygons.map((polygon) => [polygon.id, polygon]));
  const findings = [];
  const areas = [];
  const active = objects.filter((object) => object.lifecycleState === "active");
  for (const object of active) {
    const binding = object.binding;
    const note = (message) => findings.push({ objectId: object.id, message });
    if (!binding || binding.mapImageVersionId !== version.id) {
      note("No binding on this image version.");
      continue;
    }
    const layer = layerById.get(binding.layerId);
    if (!layer?.isEnabled) note("Binding layer unavailable or disabled.");
    if (binding.geometryKind === "point") {
      const point = binding.pointGeometry?.image;
      if (
        !point ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.x < 0 ||
        point.y < 0 ||
        point.x > version.sourceWidth ||
        point.y > version.sourceHeight
      )
        note("Point is missing or outside the source image.");
      continue;
    }
    const polygon = polygonById.get(binding.polygonId);
    if (!polygon || polygon.archivedAt || polygon.isHidden) {
      note("Polygon unavailable, hidden or archived.");
      continue;
    }
    if (polygon.layerId !== binding.layerId) note("Polygon layer mismatch.");
    try {
      const geometry = validateStoredMapPolygon(
        polygon.geometry,
        version.sourceWidth,
        version.sourceHeight,
      );
      if (["site", "cottage", "permanent_unit"].includes(object.kind)) {
        areas.push({
          id: object.id,
          layerId: binding.layerId,
          bounds: polygonBounds(
            geometry.vertices.map((vertex) => vertex.image),
          ),
        });
      }
    } catch {
      note("Polygon geometry failed original-image validation.");
    }
  }
  // Bounding boxes are a screening aid, not proof of intersecting polygons.
  const limited = areas.length > 1000;
  const candidates = areas.slice(0, 1000);
  let overlapCount = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      const a = candidates[i];
      const b = candidates[j];
      if (a.layerId !== b.layerId) continue;
      if (
        a.bounds.minX < b.bounds.maxX &&
        b.bounds.minX < a.bounds.maxX &&
        a.bounds.minY < b.bounds.maxY &&
        b.bounds.minY < a.bounds.maxY
      ) {
        overlapCount += 1;
        if (overlapCount <= 100)
          findings.push({
            objectId: a.id,
            otherObjectId: b.id,
            message: "Possible overlap: inspect actual polygon boundaries.",
          });
      }
    }
  }
  return {
    activeCount: active.length,
    findings,
    overlapCount,
    limited,
    publicationReady: version.readiness?.ready === true,
  };
}
