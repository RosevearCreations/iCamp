import type { ActiveSession } from "../auth/postgres.mjs";

export function importOperationalGuests293(
  session: ActiveSession,
  raw: string,
): Promise<{ guests: number; vehicles: number; reused: boolean }>;

export function readOperationalGuestReceipt293(
  session: ActiveSession,
): Promise<{
  guests: number;
  vehicles: number;
  events: number;
  complete: boolean;
} | null>;
