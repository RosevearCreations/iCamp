import assert from "node:assert/strict";
import test from "node:test";

import { checkoutErrorCode } from "../lib/reservation-checkout/core.mjs";
import {
  recordedRigLimit,
  remainingHoldSeconds,
} from "../lib/reservation-checkout/hold-clock.mjs";

test("hold display rounds remaining time up and never goes negative", () => {
  const expiry = "2026-12-06T12:00:00.000Z";
  const end = Date.parse(expiry);
  assert.equal(remainingHoldSeconds(expiry, end - 61001), 62);
  assert.equal(remainingHoldSeconds(expiry, end - 1), 1);
  assert.equal(remainingHoldSeconds(expiry, end), 0);
  assert.equal(remainingHoldSeconds(expiry, end + 5000), 0);
  assert.equal(remainingHoldSeconds("invalid", end), null);
});

test("missing or invalid rig limits never become an asserted fit", () => {
  assert.equal(recordedRigLimit(12), "12 m");
  for (const value of [null, undefined, 0, -1, NaN, Infinity]) {
    assert.equal(recordedRigLimit(value), "Not recorded — ask the office");
  }
});

test("canonical compatibility rejection has a specific checkout error", () => {
  assert.equal(
    checkoutErrorCode({ code: "ICAMP_ACCOMMODATION_INCOMPATIBLE" }),
    "ICAMP_CHECKOUT_RIG_FIT_REJECTED",
  );
  assert.equal(
    checkoutErrorCode({ code: "ICAMP_CHECKOUT_HOLD_EXPIRED" }),
    "ICAMP_CHECKOUT_HOLD_EXPIRED",
  );
});
