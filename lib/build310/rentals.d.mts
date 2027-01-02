import type { ActiveSession } from "../auth/postgres.mjs";
export function rentalDemo310(session: ActiveSession): Promise<{
  rentals: {
    id: string;
    imported_state: string;
    asset_id: string;
    asset: string;
    state: string;
    deposit_cents: string;
    held_cents: string;
  }[];
  recent: {
    request_id: string;
    rental_id: string;
    action: string;
    deposit_delta_cents: string;
    stamp: string;
    real_charge: boolean;
    physical_handover: boolean;
  }[];
} | null>;
export function rentalDemo310(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
