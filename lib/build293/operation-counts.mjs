export const operationCounts293 = Object.freeze({
  arcade_addons: 4,
  berth_inventory: 6,
  berth_rentals: 6,
  boat_reviews: 18,
  booking_events: 116,
  bookings: 36,
  breakdowns: 16,
  cabin_turnover_checklist: 40,
  cabin_turnover_plans: 8,
  cancellations: 12,
  contract_events: 216,
  corrective_actions: 15,
  crews: 8,
  employees: 32,
  equipment: 48,
  equipment_maintenance: 144,
  event_registrations: 8,
  event_staff_assignments: 8,
  facility_closures: 6,
  facility_reference: 24,
  facility_reservations: 8,
  garbage_pickup_examples: 8,
  garbage_policy_examples: 3,
  garbage_tag_examples: 3,
  guest_vehicle_profiles: 96,
  guests: 96,
  inspections: 132,
  invoice_lines: 206,
  invoices: 138,
  maintenance_schedules: 48,
  materials: 36,
  mobility_permits: 24,
  permit_appeals: 6,
  permit_violations: 6,
  purchase_order_lines: 144,
  purchase_orders: 48,
  purchase_receipts: 90,
  qualifications: 32,
  quotations: 48,
  quote_lines: 64,
  recreation_events: 8,
  recurring_stays: 12,
  rental_assets: 24,
  rental_custody: 4,
  rental_finance: 8,
  rental_rates: 8,
  rental_requests: 8,
  seasonal_contracts: 72,
  service_catalogue: 10,
  service_requests: 72,
  shifts: 128,
  simulated_payments: 115,
  site_reference: 340,
  stock_movements: 258,
  storage_agreements: 24,
  store_cart_examples: 8,
  store_stock_examples: 5,
  suppliers: 12,
  test_scenarios: 58,
  training_records: 135,
  vendor_contract_plans: 12,
  wifi_entitlements: 8,
  wifi_packages: 4,
  wifi_usage_attempts: 16,
  wifi_zones: 8,
  work_labor: 132,
  work_materials: 132,
  work_orders: 180,
});

export function checkSections293(sets) {
  const counts = new Map();
  const ids = new Set();
  for (const tables of Object.values(sets)) {
    for (const [key, rows] of Object.entries(tables)) {
      if (!Object.hasOwn(operationCounts293, key))
        throw Error("Unexpected category");
      for (const row of rows) {
        if (
          row.fictional !== true ||
          row.live ||
          ids.has(row.id) ||
          !/^CR-T-[A-Z0-9-]+$/.test(row.id)
        )
          throw Error("Unsafe or duplicate fixture");
        ids.add(row.id);
      }
      counts.set(key, (counts.get(key) ?? 0) + rows.length);
    }
  }
  for (const [key, count] of Object.entries(operationCounts293)) {
    if (counts.get(key) !== count) throw Error("Unexpected total for " + key);
  }
}
