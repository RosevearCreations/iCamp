import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultBookingRulePolicy,
  evaluateBookingDateRules,
  normalizeCottageStayLimit,
} from "../lib/booking-rules/core.mjs";

function book(
  nights,
  cottageStayLimit,
  periods = [],
  policy = defaultBookingRulePolicy,
) {
  return evaluateBookingDateRules({
    policy,
    periods,
    cottageStayLimit,
    bookingDate: "2027-06-01",
    arrivalDate: "2027-07-01",
    departureDate: "2027-07-" + String(nights + 1).padStart(2, "0"),
  });
}
test("301 a cabin can accept 14 nights without changing other cabins", () => {
  assert.equal(book(14, 14).eligible, true);
  assert.equal(book(15, 14).eligible, false);
  assert.equal(book(15, null).eligible, true);
  assert.equal(book(15, 21).eligible, true);
  assert.equal(
    book(15, undefined).effectiveMaximumStay,
    defaultBookingRulePolicy.maximumStayNights,
  );
});
test("301 the cabin ceiling cannot relax calendar or campground limits", () => {
  const peak = {
    startsOn: "2027-07-05",
    endsOn: "2027-07-09",
    maximumStayNights: 6,
    periodKind: "season",
  };
  assert.equal(book(7, 14, [peak]).eligible, false);
  assert.equal(book(6, 14, [peak]).eligible, true);
  assert.equal(
    book(8, 14, [], { ...defaultBookingRulePolicy, maximumStayNights: 7 })
      .eligible,
    false,
  );
  assert.equal(
    book(8, 7, [{ ...peak, maximumStayNights: 14 }]).eligible,
    false,
  );
  assert.equal(book(7, 7, [{ ...peak, minimumStayNights: 8 }]).eligible, false);
});
test("301 blank removes the cabin limit and invalid input is rejected", () => {
  assert.equal(normalizeCottageStayLimit("  "), null);
  assert.equal(normalizeCottageStayLimit("14"), 14);
  for (const bad of [0, 366, -1, 1.5, "two"])
    assert.throws(() => normalizeCottageStayLimit(bad), /whole number/u);
});
