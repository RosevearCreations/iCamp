import assert from "node:assert/strict";
import test from "node:test";

import { subscriptionReadiness291 } from "../lib/build291/readiness.mjs";
import {
  BUILD199_SCENARIOS,
  runBuild199Scenario,
} from "../lib/tenant-subscription/build199-sandbox.mjs";
import { subscriptionAdapterFoundation } from "../lib/tenant-subscription/foundation.mjs";

test("Build 291 lifecycle rehearsals never activate real subscriptions", () => {
  const result = subscriptionReadiness291(
    subscriptionAdapterFoundation(),
    Object.keys(BUILD199_SCENARIOS).map((name) => runBuild199Scenario(name)),
  );
  assert.equal(result.scenarios.length, 4);
  assert.equal(result.status, "HOLD_LIVE_SUBSCRIPTION");
  assert.equal(result.actualChargesEnabled, false);
  assert.equal(result.checkoutEnabled, false);
  assert.equal(result.tenantEntitlementsChanged, false);
  for (const scenario of result.scenarios) {
    assert.ok(scenario.verifiedEvents > 0);
    assert.equal(scenario.verifiedEvents, scenario.duplicatesIgnored);
  }
});
