import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeOperationalGuests293,
  fixtureUuid293,
} from "../lib/build293/operational-guests.mjs";

test("private operational import refuses unapproved or changed payloads", () => {
  for (const raw of [null, "{}", " ", '{"guests":[]}']) {
    assert.throws(
      () => decodeOperationalGuests293(raw),
      /exact approved fictional guest import file/u,
    );
  }
});

test("fixture native identities are stable and distinct", () => {
  const guest = fixtureUuid293("CR-T-GUESTS-0001");
  assert.match(
    guest,
    /^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-a[a-f0-9]{3}-[a-f0-9]{12}$/u,
  );
  assert.equal(guest, fixtureUuid293("CR-T-GUESTS-0001"));
  assert.notEqual(guest, fixtureUuid293("CR-T-GUEST-VEHICLE-PROFILES-0001"));
});
