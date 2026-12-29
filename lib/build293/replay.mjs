import * as rules from "./rehearsal.mjs";
import { operationCounts293 } from "./operation-counts.mjs";
export const inputs = [
  "wifi_entitlements",
  "wifi_packages",
  "wifi_usage_attempts",
  "facility_closures",
  "storage_agreements",
  "rental_finance",
  "purchase_order_lines",
  "purchase_receipts",
  "seasonal_contracts",
  "event_staff_assignments",
  "recreation_events",
  "breakdowns",
  "boat_reviews",
  "berth_inventory",
  "berth_rentals",
  "mobility_permits",
  "permit_appeals",
  "permit_violations",
  "store_cart_examples",
  "store_stock_examples",
  "rental_requests",
  "equipment",
  "event_registrations",
];
export function replay(scope, d) {
  if (
    !scope ||
    inputs.some(
      (k) =>
        d[k]?.length !== operationCounts293[k] ||
        d[k].some((x) => x.fictional !== true),
    )
  )
    return [];
  const results = [];
  function check(id, name, run) {
    try {
      const [pass, detail] = run();
      results.push({ id, name, pass: Boolean(pass), detail: String(detail) });
    } catch {
      results.push({
        id,
        name,
        pass: false,
        detail: "Missing or invalid example data",
      });
    }
  }
  const wifi = () =>
    rules.wireless(scope, d.wifi_entitlements, d.wifi_packages);
  const active = d.wifi_entitlements.find((x) => x.state === "active_demo");
  check("W01", "Wi-Fi expiry", () => {
    const access = wifi();
    const attempts = d.wifi_usage_attempts.filter(
      (x) =>
        (access(scope, x.entitlement_id, x.device_reference, x.attempt_at) ===
          "allowed") ===
        (x.expected === "allow_simulated"),
    );
    const outcome = access(scope, active.id, "a", active.end_at);
    return [
      attempts.length === d.wifi_usage_attempts.length &&
        outcome === "outside window" &&
        access(scope, active.id, "a", active.start_at) === "allowed",
      attempts.length + " matching access decisions. At expiry — " + outcome,
    ];
  });
  check("W02", "Revoked Wi-Fi", () => {
    const r = d.wifi_entitlements.find((x) => x.state === "revoked_demo");
    const result = wifi()(scope, r.id, "b", r.start_at);
    return [
      result === "inactive" && Date.parse(r.start_at) < Date.parse(r.end_at),
      result,
    ];
  });
  check("W03", "Two-device package", () => {
    const access = wifi();
    const log = ["a", "b", "a", "c"].map((x) =>
      access(scope, active.id, x, active.start_at),
    );
    return [
      log.join() === "allowed,allowed,allowed,device limit",
      log.join(" → "),
    ];
  });
  check("W04", "Foreign entitlement lookup", () => {
    const access = wifi();
    const answer = access("foreign", active.id, "a", active.start_at);
    return [
      answer === "denied" &&
        answer === access("foreign", "unknown", "a", active.start_at) &&
        access(scope, active.id, "a", active.start_at) === "allowed",
      answer,
    ];
  });
  const cancelled = d.rental_requests.find((x) => x.state === "cancelled_demo");
  const held = () =>
    d.rental_finance.filter(
      (x) =>
        x.kind === "deposit_hold_simulated" && x.rental_id === cancelled.id,
    );
  check("W09", "Damage review", () => {
    const entries = held();
    const result = rules.deposit(entries, cancelled.id, "damage");
    return [
      result === "held for review" &&
        rules.deposit(entries, cancelled.id, "cancel") === result &&
        entries.length === 2,
      result,
    ];
  });
  check("W10", "Rental cancellation replay", () => {
    const entries = held();
    for (let i = 0; i < 2; i++) rules.deposit(entries, cancelled.id, "cancel");
    const releases = entries.filter(
      (x) => x.kind === "deposit_release_simulated",
    );
    return [
      releases.length === 1 &&
        releases[0].amount_cents === entries[0].amount_cents,
      releases.length + " simulated releases",
    ];
  });
  check("W14", "P1 pool closure", () => {
    const checkTime = (t) =>
      rules.closed(
        d.facility_closures,
        "P1",
        "2027-08-13T" + t + ":00:00-04:00",
        "2027-08-13T" + (t + 1) + ":00:00-04:00",
      );
    const denied = checkTime(10),
      after = checkTime(15);
    return [
      denied && !after,
      "August 13 at 10 am " +
        (denied ? "closed" : "open") +
        ", 3 pm " +
        (after ? "closed" : "open"),
    ];
  });
  check("W16", "Event waitlist", () => {
    const w = d.event_registrations.find((x) => x.state === "waitlist_demo");
    const event = d.recreation_events.find((x) => x.id === w.event_id);
    const full = { ...w, state: "confirmed_demo", party_size: event.capacity };
    const queue = [full, { ...w }];
    const blocked = !rules.promote(event, queue);
    full.party_size -= w.party_size;
    const moved = rules.promote(event, queue);
    return [
      blocked &&
        moved &&
        !rules.promote(event, queue) &&
        queue[1].state === "confirmed_demo",
      queue.map((x) => x.state).join(", "),
    ];
  });
  check("W17", "Accessible event staffing", () => {
    const duty = { ...d.event_staff_assignments[0], certified: true };
    const event = d.recreation_events.find((x) => x.id === duty.event_id);
    const needs = ["Step-free access", "Lift support"];
    const tryDuty = (skills, blocks) =>
      rules.assign(event, duty, needs, skills, blocks);
    const a = tryDuty([], []),
      b = tryDuty(needs, [
        {
          employee_id: duty.employee_id,
          start: event.start_at,
          end: event.end_at,
        },
      ]),
      c = tryDuty(needs, []);
    return [
      !a.allowed && !b.allowed && c.allowed,
      a.requirements.join(" and ") +
        " · missing skills, unavailable, eligible — " +
        [a.allowed, b.allowed, c.allowed].join(", "),
    ];
  });
  check("W25", "Site delivery cancellation", () => {
    const cart = d.store_cart_examples.find(
      (x) =>
        x.state === "cancelled_demo" && x.delivery_method === "site_delivery",
    );
    const item = d.store_stock_examples.find((x) => x.id === cart.stock_id);
    const lines = [{ cart: cart.id, cents: item.price_cents * cart.quantity }];
    const reversed = rules.cancelDelivery(cart, item, lines);
    const duplicate = rules.cancelDelivery(cart, item, lines);
    const balance = lines.reduce((n, r) => n + r.cents, 0);
    return [
      reversed && !duplicate && balance === 0,
      "Folio balance " + balance + " cents",
    ];
  });
  check("T07", "March billing replay", () => {
    const c = d.seasonal_contracts.find((x) => x.status === "signed_demo");
    const ledger = new Map();
    const issue = () => rules.invoice(ledger, c, "2027-03-01");
    return [
      issue() === issue() && ledger.size === 1,
      ledger.size + " simulated invoices",
    ];
  });
  check("T08", "Storage-only site", () => {
    const a = d.storage_agreements[0];
    const result = rules.storage(
      d.storage_agreements,
      a.site_code,
      a.start,
      a.end_exclusive,
    );
    return [
      !result.transient && !result.occupancyGranted,
      "Site " +
        a.site_code +
        " · transient sale " +
        result.transient +
        " · occupancy " +
        result.occupancyGranted,
    ];
  });
  check("T12", "Equipment dispatch", () => {
    const asset = d.equipment.find((x) => x.state === "out_of_service");
    const allowed = rules.dispatch(asset, d.breakdowns);
    return [
      !allowed && d.equipment.some((x) => rules.dispatch(x, d.breakdowns)),
      asset.name + " · dispatch " + allowed,
    ];
  });
  check("T13", "Partial purchase receipt", () => {
    const line = {
      ...d.purchase_order_lines.find(
        (x) => x.received_qty > 0 && x.received_qty < x.ordered_qty,
      ),
    };
    const entries = [...d.purchase_receipts],
      n = entries.length,
      remaining = line.ordered_qty - line.received_qty;
    const denied = !rules.receive(line, entries, remaining + 1);
    return [
      denied && entries.length === n && rules.receive(line, entries, remaining),
      "Remaining " + remaining + " · excess rejected " + denied,
    ];
  });
  check("T21", "Golf cart review", () => {
    const p = d.mobility_permits.find(
      (x) =>
        x.equipment_type === "golf_cart" &&
        x.review_status === "pending_review",
    );
    const result = rules.permit(p);
    return [
      !result.issued &&
        !result.gate &&
        d.mobility_permits.some((x) => rules.permit(x).issued),
      "Permit " + result.issued + " · gate access " + result.gate,
    ];
  });
  check("T22", "Violation appeal", () => {
    const request = d.permit_appeals.find((x) => x.decision === "pending_demo");
    const report = d.permit_violations.find(
      (x) => x.id === request.violation_id,
    );
    const result = rules.appeal(
      report,
      request,
      "upheld",
      request.reviewer_employee_id,
    );
    return [
      result.audit.length === 3 && !result.gateBan,
      result.audit.map((x) => Object.values(x).join(" ")).join(" → "),
    ];
  });
  const marina = () =>
    rules.marina(
      d.boat_reviews,
      d.berth_inventory,
      d.berth_rentals,
      d.facility_closures,
    );
  const berth = d.berth_inventory[0];
  const approved = d.boat_reviews.filter(
    (x) =>
      x.review_state === "approved_demo" && x.length_m <= berth?.max_length_m,
  );
  const reserve = (fn, boat) =>
    fn(boat.id, berth.berth_code, "2027-08-20", "2027-08-21");
  check("T23", "First boat review", () => {
    const answer = reserve(
      marina(),
      d.boat_reviews.find((x) => x.review_state === "pending"),
    );
    return [answer === "review required", answer];
  });
  check("T24", "Last berth in one session", () => {
    const book = marina();
    const log = approved.slice(0, 2).map((x) => reserve(book, x));
    return [log.join() === "reserved,occupied", log.join(" → ")];
  });
  check("T25", "Dock closure", () => {
    const result = marina()(
      approved[0].id,
      berth.berth_code,
      "2027-08-10",
      "2027-08-11",
    );
    return [result === "closed", result];
  });
  return results;
}
