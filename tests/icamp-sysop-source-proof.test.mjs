import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createHash } from "node:crypto";
import { handleSysopTelemetry } from "../lib/integration-v1/sysop-telemetry-v1.mjs";
import {
  sourceProof,
  validateSample,
  enrolledPublicKey,
  readJson,
  origin,
} from "../lib/integration-v1/sysop-source-proof.mjs";
const commit = "a".repeat(40),
  token = "synthetic-token",
  stamp = 1800000000000;
function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const fingerprint = createHash("sha256")
    .update(publicKey.export({ type: "spki", format: "der" }))
    .digest("hex");
  const env = {
    ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN: token,
    ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM: privateKey.export({
      type: "pkcs8",
      format: "pem",
    }),
    VERCEL_GIT_COMMIT_SHA: commit,
  };
  const read = async (path, options = {}) => {
    if (path === "/api/version")
      return {
        status: 200,
        body: { environment: "production", buildSha: commit },
      };
    const res = await handleSysopTelemetry({
      request: new Request(origin + path, options),
      env,
      appId: "icamp",
      nowMs: stamp,
      readAggregateMetrics: () => ({
        jobsCompleted: 2,
        activeSessions: 1,
        queueDepth: 0,
      }),
    });
    return {
      status: res.status,
      body: await res.json(),
      noStore: res.headers.get("cache-control").includes("no-store"),
    };
  };
  return {
    env,
    read,
    pem,
    fingerprint,
    publicKey,
    config: { commit, token, pem, fingerprint, read, now: () => stamp },
  };
}
test("Source proof verifies real producer twice and never claims receiver ACK", async () => {
  const { config } = fixture();
  const r = await sourceProof(config);
  assert.equal(r.sourceSignedVerified, true);
  assert.equal(r.centralAckVerified, false);
  assert.equal(r.negativeChecks, true);
  assert.deepEqual(r.measuredFields, [
    ["jobsCompleted", "queueDepth", "activeSessions"],
    ["jobsCompleted", "queueDepth", "activeSessions"],
  ]);
  assert.equal(JSON.stringify(r).includes(token), false);
});
test("Missing enrollment and missing protected probe credentials are separately reported", async () => {
  const { config, env } = fixture();
  assert.equal(
    (await sourceProof({ ...config, token: "" })).state,
    "HOLD_PROTECTED_PROBE_CONFIGURATION",
  );
  delete env.ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN;
  const r = await sourceProof(config);
  assert.equal(r.state, "HOLD_SOURCE_NOT_ENROLLED");
  assert.equal(r.sourceSignedVerified, false);
});
test("Wrong release, fingerprint, stale receipt, replay and altered signature are rejected", async () => {
  const { config, read, pem, fingerprint, publicKey } = fixture();
  await assert.rejects(
    sourceProof({ ...config, commit: "b".repeat(40) }),
    /DENY_RELEASE/,
  );
  assert.throws(
    () => enrolledPublicKey(pem, "0".repeat(64)),
    /HOLD_PIN_MISMATCH/,
  );
  assert.ok(enrolledPublicKey(pem, fingerprint));
  await assert.rejects(
    sourceProof({ ...config, challenge: () => "c".repeat(64) }),
    /DENY_REUSED_SAMPLE/,
  );
  const challenge = "d".repeat(64);
  const { body } = await read("/internal/rosevear/sysop/telemetry/v1", {
    headers: {
      "x-rosevear-telemetry-token": token,
      "x-rosevear-telemetry-challenge": challenge,
    },
  });
  const options = { commit, challenge, key: publicKey, now: stamp };
  assert.ok(validateSample(body, options));
  assert.throws(
    () => validateSample(body, { ...options, now: stamp + 60000 }),
    /DENY_FRESHNESS/,
  );
  assert.throws(
    () => validateSample(body, { ...options, challenge: "e".repeat(64) }),
    /DENY_CHALLENGE/,
  );
  assert.throws(
    () =>
      validateSample(
        { ...body, payload: { ...body.payload, tenantId: "some-tenant" } },
        options,
      ),
    /DENY_SCOPE/,
  );
  assert.throws(
    () =>
      validateSample(
        {
          ...body,
          payload: {
            ...body.payload,
            metrics: { ...body.payload.metrics, queueDepth: 999 },
          },
        },
        options,
      ),
    /DENY_SIGNATURE/,
  );
  assert.throws(
    () =>
      validateSample(
        {
          ...body,
          payload: {
            ...body.payload,
            metrics: { ...body.payload.metrics, queueDepth: -1 },
          },
        },
        options,
      ),
    /DENY_METRICS/,
  );
});
test("Bounded transport accepts only expected paths and refuses redirect following", async () => {
  const verifyOptions = async (url, opts) => {
    assert.equal(url, origin + "/api/version");
    assert.equal(opts.redirect, "error");
    return new Response(JSON.stringify({ buildSha: commit }), {
      headers: { "cache-control": "private, no-store" },
    });
  };
  assert.equal(
    (await readJson("/api/version", {}, verifyOptions)).body.buildSha,
    commit,
  );
  await assert.rejects(
    readJson("/api/other", {}, verifyOptions),
    /DENY_PROBE_PATH/,
  );
  await assert.rejects(
    readJson("/api/version", {}, () => new Response("a".repeat(16385))),
    /DENY_RESPONSE_SIZE/,
  );
});
