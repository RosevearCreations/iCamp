import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const fixture = JSON.parse(
  readFileSync(
    new URL(
      "../database/fixtures/camp_rosevear_304_305_supplement.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const t = fixture.tables;

test("supplement is private, fictional and has unique stable identifiers", () => {
  assert.equal(fixture.import_mode, "staging_only_no_live_actions");
  assert.equal(fixture.tenant_slug, "camp-rosevear-sample");
  const rows = Object.values(t).flat();
  assert.equal(rows.length, fixture.total_rows);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  for (const [name, entries] of Object.entries(t)) {
    assert.equal(entries.length, fixture.counts[name]);
    assert.ok(entries.every((r) => r.fictional === true));
  }
});

test("rental inventory and event references are coherent", () => {
  for (const r of t.rental_requests) {
    assert.ok(
      t.rental_assets.some(
        (a) =>
          a.id === r.asset_id &&
          a.rate_id === r.rate_id &&
          a.state === "available_demo",
      ),
    );
    assert.ok(Date.parse(r.pickup_at) < Date.parse(r.return_at));
  }
  for (const e of t.recreation_events) {
    const confirmed = t.event_registrations
      .filter((r) => r.event_id === e.id && r.state === "confirmed_demo")
      .reduce((sum, r) => sum + r.party_size, 0);
    assert.ok(confirmed <= e.capacity);
    assert.ok(
      t.facility_reservations.some(
        (r) =>
          r.event_id === e.id &&
          r.facility_code === e.facility_code &&
          r.start_at === e.start_at &&
          r.end_at === e.end_at &&
          r.state === e.state,
      ),
    );
  }
});

test("all effects remain simulated and acceptance scenarios are unrun", () => {
  assert.ok(t.wifi_entitlements.every((r) => !r.provider_activation));
  assert.ok(t.wifi_usage_attempts.every((r) => !r.executed));
  assert.ok(t.rental_finance.every((r) => !r.real_charge));
  assert.ok(t.rental_custody.every((r) => !r.physical_handover));
  assert.ok(t.event_registrations.every((r) => !r.real_notification));
  assert.ok(t.test_scenarios.every((r) => r.state === "not_run"));
});
