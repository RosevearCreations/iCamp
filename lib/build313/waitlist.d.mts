import type { ActiveSession } from "../auth/postgres.mjs";
export function waitlistDemo313(session: ActiveSession): Promise<{
  registrations: {
    id: string;
    event_id: string;
    party_size: number;
    imported_state: string;
    state: string;
  }[];
  schedule: {
    id: string;
    name: string;
    state: string;
    capacity: number;
    staff_ready: boolean;
    closure: boolean;
    confirmed: number;
    waiting: number;
    first_waiting: string | null;
  }[];
  recent: {
    request_id: string;
    registration_id: string;
    action: string;
    stamp: string;
    real_notification: boolean;
  }[];
} | null>;
export function waitlistDemo313(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
