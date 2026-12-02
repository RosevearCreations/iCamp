import assert from "node:assert/strict";
import test from "node:test";
import {
  currentImportPool293,
  isImportConnectionError293,
  withImportPool293,
} from "../lib/build293/request-pool.mjs";

test("import requests share bounded clients and explicitly close on success and failure", async () => {
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://test.invalid/test";
  let closed = 0;
  const makePool = (config) => {
    assert.equal(config.max, 2);
    return {
      on() {},
      async end() {
        closed++;
      },
    };
  };
  try {
    await withImportPool293(async () => {
      const p = currentImportPool293();
      assert.ok(p);
      await withImportPool293(
        async () => assert.equal(currentImportPool293(), p),
        makePool,
      );
    }, makePool);
    assert.equal(closed, 1);
    assert.equal(currentImportPool293(), undefined);
    await assert.rejects(
      withImportPool293(async () => {
        throw Error("failed");
      }, makePool),
    );
    assert.equal(closed, 2);
    assert.equal(currentImportPool293(), undefined);
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  }
});

test("classifies pool exhaustion, not incorrect manifest or permission errors", () => {
  assert.equal(
    isImportConnectionError293({
      code: "XX000",
      message: "(EMAXCONNSESSION) max clients reached",
    }),
    true,
  );
  assert.equal(isImportConnectionError293({ code: "53300" }), true);
  assert.equal(isImportConnectionError293(Error("Wrong manifest")), false);
});
