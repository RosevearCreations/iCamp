import type { ActiveSession } from "../auth/postgres.mjs";
export function marinaDemo314(session: ActiveSession): Promise<{
  stays: {
    booking_id: string;
    berth_id: string;
    boat_id: string;
    arrival: string;
    departure: string;
    nights: number;
  }[];
  cancelled: {
    booking_id: string;
    berth_id: string;
    boat_id: string;
    arrival: string;
    departure: string;
    night_count: number;
    stamp: string;
  }[];
} | null>;
export function marinaDemo314(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
