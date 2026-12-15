import type { ActiveSession } from "../auth/postgres.mjs";

export function importOperationalSuppliers293(
  session: ActiveSession,
): Promise<{ suppliers: number; inserted: number }>;
