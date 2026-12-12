import type { ActiveSession } from "../auth/postgres.mjs";
type Point = [number, number];
export interface CanonicalMapEntity293 {
  key: string;
  code: string;
  kind: string;
  name: string;
  photos: { perspective: string; mediaId: string }[];
  polygon: Point[];
  pad: Point[];
  center: Point;
  trees: { xy: Point; radius: number }[];
}
export interface CanonicalMapScene293 {
  width: number;
  height: number;
  roads: Point[][];
  entities: CanonicalMapEntity293[];
  approvedEntities: number;
  hiddenEntities: number;
}
export function readCanonicalMap293(
  session: ActiveSession,
): Promise<CanonicalMapScene293 | null>;
