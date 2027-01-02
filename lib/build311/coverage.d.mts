import type { ActiveSession } from "../auth/postgres.mjs";
export function readCoverage311(session: ActiveSession): Promise<{
  shifts: {
    id: string;
    employee: string;
    role: string;
    crew: string;
    crew_name: string;
    date: string;
    start: string;
    end: string;
    qualification: string;
    expires: string | null;
    reasons: string[];
    valid_schedule: boolean;
  }[];
  groups: {
    date: string;
    crew: string;
    crew_name: string;
    planned: number;
    eligible: number;
    blocked: number;
  }[];
  training: Record<string, number>;
  staff_count: number;
} | null>;
