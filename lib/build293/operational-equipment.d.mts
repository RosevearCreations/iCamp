import type { ActiveSession } from "../auth/postgres.mjs";

export function importOperationalEquipment293(
  session: ActiveSession,
): Promise<{ equipment: number; inserted: number }>;
