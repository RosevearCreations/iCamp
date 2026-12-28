import type { ActiveSession } from "../auth/postgres.mjs";
export function readSimulation293(
  session: ActiveSession,
  category?: string,
  term?: string,
): Promise<{
  section: string;
  search: string;
  sections: { name: string; expected: number; actual: number }[];
  records: {
    fixture_id: string;
    section: string;
    source_name: string;
    payload: Record<string, unknown>;
  }[];
} | null>;
