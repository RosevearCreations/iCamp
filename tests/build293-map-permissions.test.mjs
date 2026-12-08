import assert from "node:assert/strict";
import test from "node:test";

import { hasCampgroundPermissionWithClient } from "../lib/authz/postgres.mjs";

test("map authorization checks the exact actor, campground and permission", async () => {
  const client = {
    async query(sql, params) {
      assert.match(sql, /a\.user_id = \$1/u);
      assert.match(sql, /a\.campground_id = \$2/u);
      assert.match(sql, /rp\.permission_key = \$3/u);
      assert.match(sql, /a\.assignment_state = 'active'/u);
      assert.match(sql, /a\.ends_at > statement_timestamp\(\)/u);
      assert.match(sql, /r\.lifecycle_state = 'active'/u);
      assert.doesNotMatch(sql, /icamp_private\.has_campground_permission/u);
      assert.deepEqual(params, ["actor", "camp", "campground.map"]);
      return { rows: [{ allowed: true }] };
    },
  };
  assert.equal(
    await hasCampgroundPermissionWithClient(
      client,
      "actor",
      "camp",
      "campground.map",
    ),
    true,
  );
});

test("missing or denied permissions fail closed", async () => {
  for (const rows of [[], [{ allowed: false }], [{ allowed: "true" }]]) {
    const client = { query: async () => ({ rows }) };
    assert.equal(
      await hasCampgroundPermissionWithClient(
        client,
        "actor",
        "other-camp",
        "campground.map",
      ),
      false,
    );
  }
});
