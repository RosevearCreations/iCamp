import test from "node:test";
import assert from "node:assert/strict";

import { readRentalMigrationEvidence304 } from "../lib/rental-planner/migration264-postgres.mjs";
import {
  assessRentalMigrationReadback264,
  RENTAL_MIGRATIONS264,
} from "../lib/rental-planner/migration264.mjs";

const sourceRows = RENTAL_MIGRATIONS264.map((m) => ({
  name: m.name,
  checksum_sha256: m.checksumSha256,
}));

function mockClient(results) {
  const queries = [];
  return {
    queries,
    async query(sql, args) {
      queries.push({ sql, args });
      assert.ok(results.length, "unexpected query");
      return { rows: results.shift() };
    },
  };
}

test("304 source evidence accepts the exact provider migration history", async () => {
  const client = mockClient([
    [{ ready: false }],
    [{ ready: true }],
    sourceRows,
  ]);
  const result = await readRentalMigrationEvidence304(client);
  assert.equal(result.readSucceeded, true);
  assert.deepEqual(
    result.rows,
    sourceRows.map((row, i) => ({
      ...row,
      version: RENTAL_MIGRATIONS264[i].version,
    })),
  );
  assert.match(client.queries[2].sql, /cardinality\(statements\)=1/u);
  assert.match(client.queries[2].sql, /sha256\(convert_to\(statements\[1\]/u);
  assert.deepEqual(client.queries[2].args, [sourceRows.map((r) => r.name)]);
});

test("304 present application ledger never falls back to provider history", async () => {
  const client = mockClient([[{ ready: true }], []]);
  const result = await readRentalMigrationEvidence304(client);
  assert.deepEqual(result, { readSucceeded: true, rows: [] });
  assert.equal(client.queries.length, 2);
});

test("304 missing, duplicate and modified evidence remain blocked", async () => {
  const absent = await readRentalMigrationEvidence304(
    mockClient([[{ ready: false }], [{ ready: false }]]),
  );
  assert.equal(absent.readSucceeded, false);
  for (const rows of [
    sourceRows.slice(0, 2),
    [...sourceRows, sourceRows[0]],
    sourceRows.map((r) => ({ ...r, checksum_sha256: null })),
    sourceRows.map((r) => ({ ...r, checksum_sha256: "0".repeat(64) })),
  ]) {
    const result = await readRentalMigrationEvidence304(
      mockClient([[{ ready: false }], [{ ready: true }], rows]),
    );
    const checked = assessRentalMigrationReadback264({
      production: true,
      pinnedDatabaseHost: true,
      revision: "a".repeat(40),
      ...result,
      tables: [
        ["rental_planning_offers", "rental_offer_guard"],
        ["rental_sessions263", "rental_session263_guard"],
        ["rental_allocations264", "rental_allocation264_guard"],
        ["rental_pilot_reviews264", "rental_pilot264_guard"],
      ].map(([name, guardName]) => ({
        name,
        guardName,
        forceRls: true,
        guardPresent: true,
        appDirectGrants: false,
      })),
    });
    assert.equal(checked.sourceReadbackMatched, false);
  }
});
