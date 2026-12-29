import type { ActiveSession } from "../auth/postgres.mjs";
export function readSimulation293(
  session: ActiveSession,
  category?: string,
  term?: string,
  rehearse?: boolean,
): Promise<{
  section: string;
  search: string;
  sections: { name: string; expected: number; actual: number }[];
  checks: { id: string; name: string; pass: boolean; detail: string }[];
  records: {
    fixture_id: string;
    section: string;
    source_name: string;
    payload: Record<string, unknown>;
  }[];
} | null>;
