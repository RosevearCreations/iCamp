import type { ActiveSession } from "../auth/postgres.mjs";
export function dispatchDemo309(session: ActiveSession): Promise<{
  equipment: {
    id: string;
    name: string;
    asset_code: string;
    imported_state: string;
    next_service_on: string;
    state: string;
    current_order: string | null;
  }[];
  jobs: {
    id: string;
    equipment_id: string;
    description: string;
    crew_id: string;
    status: string;
  }[];
  recent: {
    request_id: string;
    equipment_id: string;
    work_order_id: string | null;
    action: string;
    stamp: string;
  }[];
} | null>;
export function dispatchDemo309(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
