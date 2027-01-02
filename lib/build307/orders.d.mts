import type { ActiveSession } from "../auth/postgres.mjs";
export function readOrders307(session: ActiveSession): Promise<{
  suppliers: {
    id: string;
    name: string;
    terms_days: number;
    status: string;
    ordering_enabled: boolean;
  }[];
  orders: {
    id: string;
    supplier_id: string;
    imported_status: string;
    ordered_on: string;
    expected_on: string;
    total_cents: string;
    computed_cents: string;
    lines: number;
    ordered: number;
    imported: number;
    added: number;
    lifecycle: string;
  }[];
} | null>;
