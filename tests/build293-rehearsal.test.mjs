import { test } from "node:test";
import assert from "node:assert/strict";
import * as r from "../lib/build293/rehearsal.mjs";
import { replay } from "../lib/build293/replay.mjs";
test("Private simulation fails closed on missing data and scoped Wi-Fi", () => {
  assert.deepEqual(replay("a", {}), []);
  const grant = {
    id: "g",
    fictional: true,
    simulation: true,
    provider_activation: false,
    package_id: "p",
    state: "active_demo",
    start_at: "2027-01-01",
    end_at: "2027-01-02",
  };
  const access = r.wireless(
    "a",
    [grant],
    [
      {
        id: "p",
        enabled_demo: true,
        device_limit: 1,
        fictional: true,
        provider_activation: false,
      },
    ],
  );
  assert.equal(access("b", "g", "1", grant.start_at), "denied");
  assert.equal(access("a", "g", "2", grant.end_at), "outside window");
  assert.equal(access("a", "g", "2", grant.start_at), "allowed");
  assert.equal(access("a", "g", "1", grant.start_at), "device limit");
  grant.state = "revoked_demo";
  assert.equal(access("a", "g", "2", grant.start_at), "inactive");
});
test("Storage and dock overlap exclude end boundaries", () => {
  const dates = { start: "2027-01-02", end_exclusive: "2027-01-04" };
  const agreements = [{ ...dates, site_code: "A", occupancy_allowed: false }];
  assert.equal(
    r.storage(agreements, "A", "2027-01-01", "2027-01-03").transient,
    false,
  );
  assert.equal(
    r.storage(agreements, "A", "2027-01-04", "2027-01-05").transient,
    true,
  );
  const book = r.marina(
    [
      {
        id: "x",
        review_state: "approved_demo",
        reviewer_employee_id: "staff",
        length_m: 3,
      },
    ],
    [
      {
        berth_code: "b",
        status: "fictional_available",
        max_length_m: 4,
        facility_code: "D",
      },
    ],
    [],
    [
      {
        facility_code: "D",
        status: "planned_demo",
        start: dates.start,
        end: dates.end_exclusive,
      },
    ],
  );
  assert.equal(book("x", "b", dates.start, dates.end_exclusive), "closed");
  assert.equal(book("x", "b", "2027-01-04", "2027-01-06"), "reserved");
  assert.equal(book("x", "b", "2027-01-05", "2027-01-07"), "occupied");
});
test("Excess receipts and duplicate financial requests leave ledgers unchanged", () => {
  const line = { id: "l", ordered_qty: 2, received_qty: 0 };
  const entries = [];
  assert.ok(r.receive(line, entries, 1));
  assert.equal(r.receive(line, entries, 2), false);
  assert.equal(entries.length, 1);
  const payments = [
    {
      rental_id: "r",
      kind: "deposit_hold_simulated",
      real_charge: false,
      amount_cents: 100,
    },
  ];
  for (let i = 0; i < 2; i++)
    assert.equal(r.deposit(payments, "r", "cancel"), "released");
  assert.equal(payments.length, 2);
  const ledger = new Map(),
    contract = {
      id: "1",
      billing_due: "2027-03-01",
      season_year: 2027,
      annual_fee_cents: 500,
      status: "signed_demo",
    };
  assert.equal(r.invoice(ledger, contract, "2027-02-28"), null);
  for (let i = 0; i < 2; i++) r.invoice(ledger, contract, contract.billing_due);
  assert.equal(ledger.size, 1);
});
test("Waitlist capacity, eligibility and appeal evidence", () => {
  const event = { id: "e", capacity: 1, state: "scheduled_demo" };
  const queue = [{ state: "waitlist_demo", party_size: 2, event_id: "e" }];
  assert.equal(r.promote(event, queue), false);
  event.capacity = 2;
  assert.ok(r.promote(event, queue));
  assert.equal(r.promote(event, queue), false);
  assert.equal(r.permit({ review_status: "pending_review" }).issued, false);
  assert.throws(() => r.appeal({}, {}));
  assert.equal(
    r.dispatch({ state: "available", id: "a" }, [
      { equipment_id: "a", status: "open" },
    ]),
    false,
  );
});
