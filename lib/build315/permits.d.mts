import type { ActiveSession } from "../auth/postgres.mjs";
export function permitsDemo315(session: ActiveSession): Promise<{
  permits: {
    id: string;
    equipment_type: string;
    imported_state: string;
    application_on: string;
    valid_from: string;
    valid_until: string;
    state: string;
    review_date: string | null;
    evidence: boolean;
  }[];
  reviewers: { id: string; role: string }[];
  recent: {
    request_id: string;
    permit_id: string;
    decision: string;
    reviewer_id: string;
    review_date: string;
    reason: string;
    stamp: string;
    gate_access: boolean;
  }[];
} | null>;
export function permitsDemo315(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
