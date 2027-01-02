import type { ActiveSession } from "../auth/postgres.mjs";
export function readFacility312(
  session: ActiveSession,
  input?: Record<string, string> | null,
): Promise<{
  refs: { id: string; code: string; name: string; kind: string }[];
  closures: {
    id: string;
    code: string;
    start: string;
    end: string;
    reason: string;
    status: string;
  }[];
  reservations: {
    id: string;
    code: string;
    start: string;
    end: string;
    state: string;
  }[];
  result: { status: string; reasons: string[]; conflicts: string[] } | null;
} | null>;
