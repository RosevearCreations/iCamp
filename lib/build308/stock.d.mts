import type { ActiveSession } from "../auth/postgres.mjs";
export function transferDemo308(session: ActiveSession): Promise<{
  stock: {
    id: string;
    name: string;
    sku: string;
    unit: string;
    reorder_level: number;
    imported: number;
    added: number;
    central: number;
    maintenance: number;
    camp_store: number;
    reconciled: boolean;
  }[];
  recent: {
    request_id: string;
    material_id: string;
    from_bin: string;
    to_bin: string;
    quantity: number;
    recorded_by: string;
    stamp: string;
  }[];
} | null>;
export function transferDemo308(
  session: ActiveSession,
  input: Record<string, string>,
): Promise<string | null>;
