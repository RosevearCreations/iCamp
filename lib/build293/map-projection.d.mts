import type { ActiveSession } from "../auth/postgres.mjs";

export function importPrivateMap293(
  session: ActiveSession,
): Promise<{ polygons: number; utilityPoints: number }>;
