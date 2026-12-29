// One isolated rehearsal per request. No provider, controller or persistent writes.
const positive = (n) => Number.isSafeInteger(n) && n > 0;
function overlap(start, end, a, b) {
  const [s, e, x, y] = [start, end, a, b].map((v) => Date.parse(v));
  if (!(s < e && x < y)) throw Error("Invalid interval");
  return s < y && x < e;
}
export function wireless(scope, grants, packages) {
  const devices = new Map();
  return (tenant, id, device, at) => {
    if (!scope || tenant !== scope || !device) return "denied";
    const grant = grants.find((g) => g.id === id);
    const plan = packages.find((p) => p.id === grant?.package_id);
    if (
      !grant?.fictional ||
      !grant.simulation ||
      grant.provider_activation !== false ||
      !plan?.fictional ||
      !plan.enabled_demo ||
      plan.provider_activation !== false ||
      !positive(plan.device_limit)
    )
      return "denied";
    const now = Date.parse(at);
    if (grant.state !== "active_demo") return "inactive";
    if (!(Date.parse(grant.start_at) <= now && now < Date.parse(grant.end_at)))
      return "outside window";
    const seen = devices.get(id) ?? new Set();
    if (!seen.has(device) && seen.size >= plan.device_limit)
      return "device limit";
    seen.add(device);
    devices.set(id, seen);
    return "allowed";
  };
}
export function closed(closures, code, start, end) {
  return closures.some(
    (c) =>
      c.facility_code === code &&
      c.status === "planned_demo" &&
      overlap(start, end, c.start, c.end),
  );
}
export function storage(agreements, site, start, end) {
  const reserved = agreements.some(
    (a) =>
      a.site_code === site &&
      a.occupancy_allowed === false &&
      overlap(start, end, a.start, a.end_exclusive),
  );
  return { transient: !reserved, occupancyGranted: false };
}
export function marina(boats, inventory, existing, closures) {
  const bookings = [...existing];
  return (id, code, start, end) => {
    const boat = boats.find((b) => b.id === id);
    if (boat?.review_state !== "approved_demo" || !boat.reviewer_employee_id)
      return "review required";
    const berth = inventory.find((b) => b.berth_code === code);
    if (
      berth?.status !== "fictional_available" ||
      !(boat.length_m > 0 && boat.length_m <= berth.max_length_m)
    )
      return "unsuitable";
    if (!(Date.parse(start) < Date.parse(end))) return "invalid dates";
    if (closed(closures, berth.facility_code, start, end)) return "closed";
    if (
      bookings.some(
        (b) =>
          b.berth_code === code &&
          overlap(start, end, b.start, b.end_exclusive),
      )
    )
      return "occupied";
    bookings.push({
      berth_code: code,
      start,
      end_exclusive: end,
      boat_review_id: id,
    });
    return "reserved";
  };
}
export function receive(line, entries, qty) {
  const prior = entries.filter((e) => e.purchase_order_line_id === line.id);
  const used = prior.reduce((n, r) => n + r.quantity, 0);
  if (
    !positive(line.ordered_qty) ||
    !positive(qty) ||
    prior.some((e) => !positive(e.quantity)) ||
    used !== line.received_qty ||
    used + qty > line.ordered_qty
  )
    return false;
  entries.push({ purchase_order_line_id: line.id, quantity: qty });
  line.received_qty += qty;
  return true;
}
export function invoice(ledger, contract, date) {
  if (
    contract.status !== "signed_demo" ||
    date !== contract.billing_due ||
    !positive(contract.annual_fee_cents)
  )
    return null;
  const key = contract.id + "/" + contract.season_year;
  if (!ledger.has(key))
    ledger.set(key, { key, due: date, cents: contract.annual_fee_cents });
  return ledger.get(key);
}
export function deposit(entries, id, action) {
  const history = entries.filter((x) => x.rental_id === id);
  const hold = history.find((x) => x.kind === "deposit_hold_simulated");
  if (!positive(hold?.amount_cents) || hold.real_charge !== false)
    return "no hold";
  if (history.some((x) => x.kind === "deposit_release_simulated"))
    return "released";
  if (history.some((x) => x.kind === "damage_review")) return "held for review";
  if (!["damage", "cancel"].includes(action))
    throw Error("Unsupported decision");
  entries.push({
    rental_id: id,
    kind: action === "damage" ? "damage_review" : "deposit_release_simulated",
    amount_cents: hold.amount_cents,
    real_charge: false,
  });
  return action === "damage" ? "held for review" : "released";
}
export function cancelDelivery(cart, item, folio) {
  if (
    cart.delivery_method !== "site_delivery" ||
    cart.real_charge !== false ||
    cart.stock_id !== item.id ||
    !positive(cart.quantity) ||
    !positive(item.price_cents)
  )
    return false;
  const amount = cart.quantity * item.price_cents;
  const lines = folio.filter((x) => x.cart === cart.id);
  if (lines.length !== 1 || lines[0].cents !== amount) return false;
  folio.push({ cart: cart.id, cents: -amount });
  return true;
}
export function promote(event, registrations) {
  const queue = registrations.filter((x) => x.event_id === event.id);
  const waiting = queue.find((x) => x.state === "waitlist_demo");
  const used = queue
    .filter((x) => x.state === "confirmed_demo")
    .reduce((a, b) => a + b.party_size, 0);
  if (
    event.state !== "scheduled_demo" ||
    !positive(event.capacity) ||
    !waiting ||
    queue.some((x) => !positive(x.party_size)) ||
    used + waiting.party_size > event.capacity
  )
    return false;
  waiting.state = "confirmed_demo";
  return true;
}
export function assign(event, duty, requirements, skills, blocked) {
  const allowed =
    duty.event_id === event.id &&
    duty.certified === true &&
    Date.parse(duty.shift_start) <= Date.parse(event.start_at) &&
    Date.parse(duty.shift_end) >= Date.parse(event.end_at) &&
    requirements.every((x) => skills.includes(x)) &&
    !blocked.some(
      (x) =>
        x.employee_id === duty.employee_id &&
        overlap(event.start_at, event.end_at, x.start, x.end),
    );
  return { requirements, allowed };
}
export function dispatch(asset, reports) {
  return (
    asset.state === "available" &&
    !reports.some((x) => x.equipment_id === asset.id && x.status === "open")
  );
}
export function permit(p) {
  return {
    issued:
      p.review_status === "approved_demo" && Boolean(p.reviewer_employee_id),
    gate: false,
  };
}
export function appeal(violation, request, decision, reviewer) {
  if (
    !violation.evidence_reference ||
    request.violation_id !== violation.id ||
    request.decision !== "pending_demo" ||
    !reviewer ||
    !["upheld", "overturned"].includes(decision)
  )
    throw Error("Incomplete review");
  return {
    audit: [
      { violation: violation.id, evidence: violation.evidence_reference },
      { appeal: request.id, submitted: request.submitted_on },
      { decision, reviewer },
    ],
    gateBan: false,
  };
}
