import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("Build303 preserves immutable tag evidence and locks exact eligible pickup", () => {
  const sql = readFileSync(
    new URL(
      "../database/migrations/0261_build303_garbage_redemption_scope.sql",
      import.meta.url,
    ),
    "utf8",
  );
  for (const rule of [
    "old.redeemed_at is not null",
    "Issued sale evidence is immutable",
    "p.id=new.redeemed_pickup_id",
    "p.organization_id=new.organization_id",
    "p.campground_id=new.campground_id",
    "p.accommodation_id=new.accommodation_id",
    "p.reservation_id is not distinct from new.reservation_id",
    "p.stream=new.stream",
    "p.service_mode='paid_on_demand'",
    "p.state not in ('completed','cancelled')",
    "for update;",
    "if not found then",
  ]) {
    assert.ok(sql.includes(rule), rule);
  }
  assert.doesNotMatch(
    sql,
    /security definer|grant\s|disable row level security/iu,
  );
});
