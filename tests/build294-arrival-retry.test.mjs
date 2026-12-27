import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeFrontDeskCheckInInput } from "../lib/front-desk-check-in/core.mjs";
import { assertArrivalRetry } from "../lib/front-desk-check-in/retry.mjs";

const vehicle = "a1111111-1111-4111-8111-111111111111";
const input = normalizeFrontDeskCheckInInput({
  occupantCount: 2,
  visitorCount: 1,
  vehicleCount: 1,
  vehicleProfileIds: [vehicle],
  rulesAcknowledged: true,
  credentialRequestCount: 2,
  rentalRequests: "Kayak, Kayak",
  storeRequests: "Ice:2",
});
const saved = {
  status: "checked_in",
  check_in_channel: "staff",
  verified_occupant_count: 2,
  verified_visitor_count: 1,
  verified_vehicle_count: 1,
  verified_pet_count: 0,
  saved_stay_snapshot: { vehicles: [{ id: vehicle }], pets: [] },
  credential_request_count: 2,
  check_in_notes: null,
  balance_override_used: false,
};
const lines = [
  ...input.storeRequests,
  { requestKind: "access_credential", quantity: 2 },
  ...input.rentalRequests,
];
test("unchanged active arrival retries tolerate reordered lines and profile ID case", () => {
  assert.doesNotThrow(() =>
    assertArrivalRetry(
      saved,
      { ...input, vehicleProfileIds: [vehicle.toUpperCase()] },
      "staff",
      lines,
    ),
  );
});
test("departed and cancelled arrivals cannot return a successful check-in", () => {
  for (const status of ["completed", "cancelled", "confirmed"])
    assert.throws(
      () => assertArrivalRetry({ ...saved, status }, input, "staff", lines),
      /no longer checked in/u,
    );
});
test("changed arrival details, duplicate counts and override evidence cannot silently succeed", () => {
  for (const change of [
    { occupantCount: 3 },
    { visitorCount: 0 },
    { vehicleCount: 2 },
    { petCount: 1 },
    { vehicleProfileIds: [] },
    { credentialRequestCount: 1 },
    { notes: "Edited" },
    { rentalRequests: input.rentalRequests.slice(1) },
    { storeRequests: [{ ...input.storeRequests[0], quantity: 3 }] },
  ])
    assert.throws(
      () => assertArrivalRetry(saved, { ...input, ...change }, "staff", lines),
      /different details/u,
    );
  assert.throws(
    () => assertArrivalRetry(saved, input, "sms", lines),
    /different details/u,
  );
  assert.throws(
    () =>
      assertArrivalRetry(
        {
          ...saved,
          balance_override_used: true,
          balance_override_reason: "Synthetic",
        },
        input,
        "staff",
        lines,
      ),
    /different details/u,
  );
});
