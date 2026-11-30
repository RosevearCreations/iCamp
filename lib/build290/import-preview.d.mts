export const IMPORT_HEADERS: Readonly<
  Record<"sites" | "campers" | "reservations" | "seasonal", string>
>;
export function parseCsv290(source: string): string[][];
export function previewMigration290(
  sources: Partial<Record<keyof typeof IMPORT_HEADERS, string>>,
): {
  counts: Record<string, number>;
  findings: { dataset: string; row: number; message: string }[];
  totalCents: number;
  depositCents: number;
  outstandingCents: number;
  validFinancialRows: number;
  state: string;
  persisted: false;
  liveReconciled: false;
};
