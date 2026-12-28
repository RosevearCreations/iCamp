import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkSections293,
  operationCounts293,
} from "../lib/build293/operation-counts.mjs";

function example() {
  let id = 0;
  return {
    sample: Object.fromEntries(
      Object.entries(operationCounts293).map(([key, count]) => [
        key,
        Array.from({ length: count }, () => ({
          id: "CR-T-TEST-" + ++id,
          fictional: true,
        })),
      ]),
    ),
  };
}
test("293 covers the archive, supplement and private operating examples", () => {
  const sets = example();
  assert.equal(Object.keys(sets.sample).length, 68);
  assert.equal(Object.values(sets.sample).flat().length, 3808);
  sets.extra = { test_scenarios: sets.sample.test_scenarios.splice(30) };
  checkSections293(sets);
});
test("293 refuses missing, swapped, duplicate and live rows", () => {
  for (const change of [
    (s) => s.guests.pop(),
    (s) => s.guests.push(s.bookings.pop()),
    (s) => (s.bookings[0].id = s.guests[0].id),
    (s) => (s.simulated_payments[0].live = true),
    (s) => (s.shifts[0].fictional = false),
    (s) => (s.unrecognized = []),
  ]) {
    const sets = example();
    change(sets.sample);
    assert.throws(() => checkSections293(sets));
  }
});
