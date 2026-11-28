import assert from "node:assert/strict";
import test from "node:test";

import {
  IMPORT_HEADERS,
  parseCsv290,
  previewMigration290,
} from "../lib/build290/import-preview.mjs";

const sources = {
  sites: IMPORT_HEADERS.sites + "\n12,Site 12,campsite",
  campers: IMPORT_HEADERS.campers + '\nC1,"Example, Camper"',
  reservations:
    IMPORT_HEADERS.reservations + "\nR1,C1,12,2027-05-01,2027-05-03,226.00,50",
  seasonal: IMPORT_HEADERS.seasonal,
};

test("Build 290 parses quoted CSV without splitting embedded commas", () => {
  assert.deepEqual(parseCsv290('a,b\r\n"x,y","z""q"'), [
    ["a", "b"],
    ["x,y", 'z"q'],
  ]);
  assert.throws(() => parseCsv290('a,"unterminated'));
});

test("Build 290 calculates source totals in exact cents without persistence", () => {
  const review = previewMigration290(sources);
  assert.equal(review.findings.length, 0);
  assert.equal(review.totalCents, 22600);
  assert.equal(review.depositCents, 5000);
  assert.equal(review.outstandingCents, 17600);
  assert.equal(review.persisted, false);
  assert.equal(review.liveReconciled, false);
});

test("Build 290 flags duplicate references, invalid dates and overlap", () => {
  const review = previewMigration290({
    ...sources,
    reservations:
      sources.reservations +
      "\nR1,C1,12,2027-05-01,2027-05-03,226,50" +
      "\nR2,missing,12,2027-02-30,2027-05-03,10,20",
    seasonal:
      IMPORT_HEADERS.seasonal +
      "\nS1,C1,12,2027-05-02,2027-10-01,500,50",
  });
  assert.equal(review.state, "REVIEW_REQUIRED");
  assert.equal(review.findings.length, 5);
});
