import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("305B adds scoped facility identity and availability checks", () => {
  const sql = read(
    "database/migrations/0262_build305_facility_event_identity.sql",
  );
  assert.match(
    sql,
    /foreign key \(organization_id,campground_id,facility_asset_id\)/u,
  );
  assert.match(sql, /a\.asset_class='facility'/u);
  assert.match(sql, /recreation_requests_facility305_guard/u);
  assert.match(sql, /a\.operating_state='operational'/u);
  assert.doesNotMatch(sql, /grant .* to (public|anon|authenticated)/iu);
});

test("305B facility identity is checked and carried into event saves", () => {
  const code = read("lib/recreation-events/postgres.mjs");
  assert.match(code, /facilitySchema305/u);
  assert.match(
    code,
    /a\.id=\$1 and a\.organization_id=\$2 and a\.campground_id=\$3/u,
  );
  assert.match(code, /facility_asset_id=\$19/u);
  assert.match(code, /facilityCode = facility.code/u);
  assert.match(
    code,
    /lower\(trim\(location_name\)\)=lower\(trim\(\$9::text\)\)/u,
  );
  assert.match(
    code,
    /Resolve active event requests before changing the facility/u,
  );
  assert.match(
    code,
    /Request replay must match the original submitted details/u,
  );
  const page = read("app/workspaces/management/campgrounds/events/page.tsx");
  assert.match(page, /Registered campground facility/u);
  assert.match(page, /facilityOptions\.facilities\.map/u);
});
