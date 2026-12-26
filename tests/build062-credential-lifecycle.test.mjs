import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  assertCredentialReplay294,
  classifyCredentialValidityChange,
  credentialNeedsGeneratedSecret,
  normalizeCredentialLifecycleReason,
  normalizeReservationCredentialProvisionInput,
} from "../lib/access-credential-lifecycle/core.mjs";

test("Build 062 normalizes reservation credential provisioning", () => {
  const value = normalizeReservationCredentialProvisionInput({
    credentialType: "wristband",
    subjectLabel: "Site 14 wristband",
  });

  assert.equal(value.credentialType, "wristband");
  assert.equal(value.syncWithStay, true);
  assert.equal(value.providerCode, null);
});

test("Build 062 isolates provider references from local credentials", () => {
  assert.throws(
    () =>
      normalizeReservationCredentialProvisionInput({
        credentialType: "key_card",
        subjectLabel: "Cabin key card",
        providerCode: "gate_vendor",
        providerCredentialReference: "abc",
      }),
    /only allowed for provider-reference/u,
  );

  const provider = normalizeReservationCredentialProvisionInput({
    credentialType: "provider_reference",
    subjectLabel: "Vendor credential",
    providerCode: "gate_vendor",
    providerCredentialReference: "credential-123",
  });

  assert.equal(provider.providerCode, "gate_vendor");
});

test("Build 062 classifies stay-synchronized validity changes", () => {
  assert.equal(
    classifyCredentialValidityChange(
      "2026-10-20T15:00:00Z",
      "2026-10-21T15:00:00Z",
    ),
    "validity_extended",
  );
  assert.equal(
    classifyCredentialValidityChange(
      "2026-10-21T15:00:00Z",
      "2026-10-20T15:00:00Z",
    ),
    "validity_shortened",
  );
  assert.equal(
    classifyCredentialValidityChange(
      "2026-10-20T15:00:00Z",
      "2026-10-20T15:00:00Z",
    ),
    "unchanged",
  );
});

test("Build 062 identifies credential types that need generated bearer secrets", () => {
  assert.equal(credentialNeedsGeneratedSecret("qr_pass"), true);
  assert.equal(credentialNeedsGeneratedSecret("keypad_pin"), true);
  assert.equal(credentialNeedsGeneratedSecret("key_card"), false);
});

test("Build 062 requires meaningful lifecycle reasons", () => {
  assert.equal(
    normalizeCredentialLifecycleReason("Guest reported wristband lost"),
    "Guest reported wristband lost",
  );
  assert.throws(() => normalizeCredentialLifecycleReason("x"), /at least 3/u);
});

test("Build 062 schema and service preserve canonical lifecycle boundaries", () => {
  const sql = fs.readFileSync(
    new URL(
      "../database/migrations/0081_credential_lifecycle_checkin_checkout.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const service = fs.readFileSync(
    new URL("../lib/access-credential-lifecycle/postgres.mjs", import.meta.url),
    "utf8",
  );

  assert.match(
    sql,
    /create table public\.reservation_access_credential_assignments/u,
  );
  assert.match(sql, /campground_credential_lifecycle_policies/u);
  assert.match(sql, /validity_extended/u);
  assert.match(sql, /validity_shortened/u);
  assert.match(service, /provisionReservationCredential/u);
  assert.match(service, /syncReservationCredentialValidityWithClient/u);
  assert.match(service, /revokeReservationCredentialsWithClient/u);
  assert.match(service, /replaceLostReservationCredential/u);
  assert.match(service, /generatedSecretStored:\s*false/u);
});

test("Build 062 hooks canonical reservation workflows", () => {
  const checkIn = fs.readFileSync(
    new URL("../lib/front-desk-check-in/postgres.mjs", import.meta.url),
    "utf8",
  );
  const checkOut = fs.readFileSync(
    new URL("../lib/front-desk-check-out/postgres.mjs", import.meta.url),
    "utf8",
  );
  const management = fs.readFileSync(
    new URL("../lib/reservation-management/postgres.mjs", import.meta.url),
    "utf8",
  );

  assert.match(checkIn, /provisionCheckedInReservationCredential/u);
  assert.match(checkOut, /revokeReservationCredentialsWithClient/u);
  assert.match(checkOut, /credentialLifecycleRevokedCount/u);
  assert.match(management, /syncReservationCredentialValidityWithClient/u);
  assert.match(management, /credentialLifecycleExtended/u);
  assert.match(management, /credentialLifecycleShortened/u);
  assert.match(management, /credentialLifecycleRevokedCount/u);
});

test("Build 294 rejects cross-reservation credential idempotency replay", () => {
  const service = fs.readFileSync(
    new URL("../lib/access-credential-lifecycle/postgres.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    service,
    /if \(existing\.rows\[0\]\.reservation_id !== reservationId\) \{\s*throw new Error\(/u,
  );
  assert.match(
    service,
    /Credential idempotency key belongs to another reservation/u,
  );
});

test("294 retries must match the original credential and replacement context", () => {
  const value = normalizeReservationCredentialProvisionInput({
    credentialType: "qr_pass",
    subjectLabel: "Synthetic stay pass",
  });
  const row = {
    credential_type: "qr_pass",
    subject_label: value.subjectLabel,
    sync_with_stay: true,
    source_channel: "staff",
    replacement_for_assignment_id: null,
    provider_matches: true,
  };
  const check = (changes = {}) =>
    assertCredentialReplay294({ ...row, ...changes }, value, "staff", null);
  assert.doesNotThrow(() => check());
  for (const change of [
    { credential_type: "wristband" },
    { subject_label: "Different stay pass" },
    { sync_with_stay: false },
    { source_channel: "web" },
    { replacement_for_assignment_id: "another-pass" },
    { provider_matches: false },
    { provider_matches: null },
  ])
    assert.throws(() => check(change), /original request/u);
  const replaced = { ...row, replacement_for_assignment_id: "original-pass" };
  assert.doesNotThrow(() =>
    assertCredentialReplay294(replaced, value, "staff", "original-pass"),
  );
  assert.throws(
    () => assertCredentialReplay294(replaced, value, "staff", "different-pass"),
    /original request/u,
  );
});

test("294 provider equality is scoped to the prior request before replay returns", () => {
  const source = fs.readFileSync(
    new URL("../lib/access-credential-lifecycle/postgres.mjs", import.meta.url),
    "utf8",
  );
  const replay = source
    .split("const existing = await client.query(")[1]
    .split("const context = await lifecycleContext")[0];
  assert.ok(replay.includes("c.provider_code is not distinct from $3::text"));
  assert.ok(
    replay.includes(
      "c.provider_credential_reference is not distinct from $4::text",
    ),
  );
  const match = replay.indexOf("assertCredentialReplay294(");
  assert.ok(
    match > replay.indexOf("reservation_id !== reservationId") &&
      match < replay.indexOf('await client.query("commit")'),
  );
  assert.match(replay, /generatedSecret: null/u);
});
