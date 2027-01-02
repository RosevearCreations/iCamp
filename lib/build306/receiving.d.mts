import type { ActiveSession } from "../auth/postgres.mjs";
type Summary = {
  lines: {
    id: string;
    material: string;
    order_status: string;
    ordered: number;
    baseline: number;
    saved: number;
    original_received: number;
    remaining: number;
  }[];
  recent: {
    request_id: string;
    line_id: string;
    material_id: string;
    quantity: number;
    recorded_by: string;
    stamp: string;
  }[];
  movements: { material_id: string; received: number }[];
};
export function receiveDemo306(session: ActiveSession): Promise<Summary | null>;
export function receiveDemo306(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
