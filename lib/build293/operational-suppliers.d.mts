import type { ActiveSession } from "../auth/postgres.mjs";

export function importOperationalSuppliers293(
  session: ActiveSession,
): Promise<{ suppliers: number; inserted: number }>;

export function readOperationalSupplierReceipt293(
  session: ActiveSession,
): Promise<{
  expected: number;
  matched: number;
  audited: number;
  complete: boolean;
  requiresReview: boolean;
} | null>;
