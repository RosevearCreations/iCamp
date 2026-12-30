import type { ActiveSession } from "../auth/postgres.mjs";
type Summary = {
  history: {
    appeal_id: string;
    decision: string;
    reviewer: string;
    stamp: string;
    audit: Record<string, string>[];
  }[];
  stays: {
    berth_id: string;
    boat_id: string;
    arrival: string;
    departure: string;
  }[];
  pending: { id: string; evidence: string }[];
  boats: string[];
  berths: { id: string; code: string }[];
};
export function sharedDemo293(session: ActiveSession): Promise<Summary | null>;
export function sharedDemo293(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
