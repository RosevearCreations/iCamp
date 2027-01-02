import type { ActiveSession } from "../auth/postgres.mjs";
export function wifiDemo316(session: ActiveSession): Promise<{
  entitlements: {
    id: string;
    imported_state: string;
    start_at: string;
    end_at: string;
    package_name: string;
    device_limit: number;
    state: string;
    used_devices: number;
    last_at: string | null;
  }[];
  recent: {
    request_id: string;
    entitlement_id: string;
    action: string;
    exercise_at: string;
    device_reference: string | null;
    outcome: string;
    provider_activation: boolean;
  }[];
} | null>;
export function wifiDemo316(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
