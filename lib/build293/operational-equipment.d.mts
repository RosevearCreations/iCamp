import type { ActiveSession } from "../auth/postgres.mjs";

export function importOperationalEquipment293(
  session: ActiveSession,
): Promise<{ equipment: number; inserted: number }>;

export function readOperationalEquipmentReceipt293(
  session: ActiveSession,
): Promise<{
  expected: number;
  matched: number;
  audited: number;
  complete: boolean;
  requiresReview: boolean;
} | null>;
