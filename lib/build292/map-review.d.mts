import type { CampgroundMapImageVersion } from "../map-images/postgres.mjs";
import type { MapLayerRecord } from "../map-layers/postgres.mjs";
import type { MapObjectRecord } from "../map-objects/postgres.mjs";
import type { MapPolygonRecord } from "../map-polygons/postgres.mjs";

export function reviewMap292(
  version: CampgroundMapImageVersion,
  objects: MapObjectRecord[],
  polygons: MapPolygonRecord[],
  layers: MapLayerRecord[],
): {
  activeCount: number;
  findings: {
    objectId: string;
    otherObjectId?: string;
    message: string;
  }[];
  overlapCount: number;
  limited: boolean;
  publicationReady: boolean;
};
