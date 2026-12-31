import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import {
  SYSOP_TELEMETRY_PATH,
  SYSOP_TELEMETRY_SCHEMA,
} from "./sysop-telemetry-v1.mjs";

export const origin = "https://i-camp-pi.vercel.app";
const keys = (obj, expected) =>
  obj !== null &&
  typeof obj === "object" &&
  !Array.isArray(obj) &&
  Object.keys(obj).sort().join(",") === expected.split(" ").sort().join(",");
const format = (value, size) =>
  typeof value === "string" &&
  value.length === size &&
  /^[a-f0-9]+$/.test(value);
const count = (n) =>
  n === null || (Number.isSafeInteger(n) && n >= 0 && n < 2147483647);
const canonical = (v) =>
  Array.isArray(v)
    ? "[" + v.map(canonical).join(",") + "]"
    : v && typeof v === "object"
      ? "{" +
        Object.keys(v)
          .sort()
          .map((k) => JSON.stringify(k) + ":" + canonical(v[k]))
          .join(",") +
        "}"
      : JSON.stringify(v);
const requireCheck = (ok, code) => {
  if (!ok) throw Error(code);
};

export function enrolledPublicKey(pem, fingerprint) {
  requireCheck(
    typeof pem === "string" &&
      pem.startsWith("-----BEGIN PUBLIC KEY-----") &&
      pem.length <= 1024 &&
      format(fingerprint, 64),
    "HOLD_PIN_REQUIRED",
  );
  const key = createPublicKey(pem);
  requireCheck(
    key.asymmetricKeyType === "ed25519" &&
      createHash("sha256")
        .update(key.export({ type: "spki", format: "der" }))
        .digest("hex") === fingerprint,
    "HOLD_PIN_MISMATCH",
  );
  return key;
}
export function validateSample(
  body,
  { commit, challenge, key, now = Date.now() },
) {
  requireCheck(
    keys(body, "payload signature") && format(body.signature, 128),
    "DENY_ENVELOPE",
  );
  const p = body.payload;
  requireCheck(
    keys(
      p,
      "schema protocolVersion appId sourceCommit eventId nonce issuedAtMs expiresAtMs state challenge metricsWindowSeconds metrics sysop dataClass tenantId authorizesAction",
    ),
    "DENY_PAYLOAD",
  );
  requireCheck(
    format(commit, 40) &&
      p.sourceCommit === commit &&
      p.schema === SYSOP_TELEMETRY_SCHEMA &&
      p.protocolVersion === "1.2" &&
      p.appId === "icamp" &&
      p.state === "UNKNOWN" &&
      p.dataClass === "NON_SENSITIVE_AGGREGATE" &&
      p.tenantId === null &&
      p.authorizesAction === false &&
      p.metricsWindowSeconds === 60,
    "DENY_SCOPE",
  );
  requireCheck(
    format(challenge, 64) &&
      p.challenge === challenge &&
      format(p.nonce, 32) &&
      format(p.eventId, 32),
    "DENY_CHALLENGE",
  );
  requireCheck(
    Number.isSafeInteger(p.issuedAtMs) &&
      p.issuedAtMs <= now + 2000 &&
      p.expiresAtMs === p.issuedAtMs + 60000 &&
      now < p.expiresAtMs,
    "DENY_FRESHNESS",
  );
  requireCheck(
    keys(
      p.metrics,
      "requests serverErrors jobsCompleted jobsFailed queueDepth latencyP95Ms activeSessions",
    ) && Object.values(p.metrics).every(count),
    "DENY_METRICS",
  );
  const s = p.sysop;
  requireCheck(
    keys(
      s,
      "eventKind observedAtMs processUptimeSec restartCount lastRestartAtMs bootTimeMs rebootIsIndependentlyWitnessed",
    ) &&
      s.eventKind === "HEARTBEAT" &&
      s.observedAtMs === p.issuedAtMs &&
      count(s.processUptimeSec) &&
      s.restartCount === null &&
      s.lastRestartAtMs === null &&
      s.bootTimeMs === null &&
      s.rebootIsIndependentlyWitnessed === false,
    "DENY_SYSOP",
  );
  requireCheck(
    verify(
      null,
      Buffer.from(canonical(p)),
      key,
      Buffer.from(body.signature, "hex"),
    ),
    "DENY_SIGNATURE",
  );
  return {
    nonce: p.nonce,
    eventId: p.eventId,
    measured: Object.entries(p.metrics)
      .filter(([, v]) => v !== null)
      .map(([k]) => k),
  };
}
export async function readJson(path, options = {}, fetcher = fetch) {
  requireCheck(
    path === "/api/version" ||
      path === SYSOP_TELEMETRY_PATH ||
      path === SYSOP_TELEMETRY_PATH + "?probe=1",
    "DENY_PROBE_PATH",
  );
  const res = await fetcher(origin + path, {
    ...options,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 405 && options.method === "POST") {
    await res.body?.cancel();
    return { status: 405, body: null, noStore: false };
  }
  const reader = res.body?.getReader();
  requireCheck(reader, "DENY_EMPTY");
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16384) throw Error("DENY_RESPONSE_SIZE");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  let body;

  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Error("DENY_RESPONSE_JSON");
  }
  return {
    status: res.status,
    body,
    noStore: (res.headers.get("cache-control") ?? "")
      .split(",")
      .some((x) => x.trim().toLowerCase() === "no-store"),
  };
}
export async function sourceProof({
  commit,
  token,
  pem,
  fingerprint,
  read = readJson,
  now = () => Date.now(),
  challenge = () => randomBytes(32).toString("hex"),
}) {
  requireCheck(format(commit, 40), "DENY_RELEASE");
  const release = await read("/api/version");
  requireCheck(
    release.status === 200 &&
      release.body.environment === "production" &&
      release.body.buildSha === commit,
    "DENY_RELEASE",
  );
  const path = SYSOP_TELEMETRY_PATH;
  const denied = await read(path);
  requireCheck(
    denied.noStore &&
      ((denied.status === 401 && denied.body.state === "NOT_AUTHORIZED") ||
        (denied.status === 503 && denied.body.state === "NOT_ENROLLED")) &&
      denied.body.connected === false &&
      denied.body.authorizesAction === false,
    "DENY_ANONYMOUS_CONTRACT",
  );
  const query = await read(path + "?probe=1");
  requireCheck(
    query.status === 404 &&
      query.noStore &&
      query.body.state === "DENY_SCOPE" &&
      query.body.authorizesAction === false,
    "DENY_QUERY_CONTRACT",
  );
  const post = await read(path, { method: "POST" });
  requireCheck(post.status === 405, "DENY_METHOD_CONTRACT");
  const base = {
    commit,
    anonymousStatus: denied.status,
    negativeChecks: true,
    sourceSignedVerified: false,
    centralAckVerified: false,
  };
  if (denied.status === 503)
    return { ...base, state: "HOLD_SOURCE_NOT_ENROLLED" };
  if (!token || !pem || !fingerprint)
    return { ...base, state: "HOLD_PROTECTED_PROBE_CONFIGURATION" };
  const key = enrolledPublicKey(pem, fingerprint);
  const headers = { "x-rosevear-telemetry-token": token };
  const wrong = await read(path, {
    headers: { ...headers, "x-rosevear-telemetry-challenge": "bad" },
  });
  requireCheck(
    wrong.status === 400 &&
      wrong.noStore &&
      wrong.body.state === "DENY_CHALLENGE" &&
      wrong.body.authorizesAction === false,
    "DENY_MALFORMED_CHALLENGE",
  );
  const receipts = [];
  for (let i = 0; i < 2; i++) {
    const c = challenge();
    const sample = await read(path, {
      headers: { ...headers, "x-rosevear-telemetry-challenge": c },
    });
    requireCheck(
      sample.status === 200 && sample.noStore,
      "DENY_SIGNED_RESPONSE",
    );
    receipts.push({
      challenge: c,
      ...validateSample(sample.body, { commit, challenge: c, key, now: now() }),
    });
  }
  requireCheck(
    receipts[0].challenge !== receipts[1].challenge &&
      receipts[0].nonce !== receipts[1].nonce &&
      receipts[0].eventId !== receipts[1].eventId,
    "DENY_REUSED_SAMPLE",
  );
  const final = await read("/api/version");
  requireCheck(
    final.status === 200 && final.body.buildSha === commit,
    "DENY_RELEASE_CHANGED",
  );
  return {
    ...base,
    sourceSignedVerified: true,
    state: "SOURCE_VERIFIED_RECEIVER_PENDING",
    measuredFields: receipts.map((x) => x.measured),
  };
}
