import type { ActiveSession } from "../auth/postgres.mjs";

export function importBlueprint293(
  session: ActiveSession,
  raw: string,
): Promise<{
  state: "CATALOGUE_IMPORTED";
  accommodations: number;
  facilities: number;
  reused: boolean;
}>;
