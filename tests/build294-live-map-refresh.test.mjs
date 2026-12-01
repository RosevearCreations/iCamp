import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const discovery = readFileSync(
  new URL("../app/booking/map/discovery-results.tsx", import.meta.url),
  "utf8",
);
const page = readFileSync(
  new URL("../app/booking/map/page.tsx", import.meta.url),
  "utf8",
);

test("map refresh is read-only, visible-tab bounded and cleaned up", () => {
  assert.match(discovery, /if \(refreshing\) return;/u);
  assert.match(discovery, /document\.visibilityState === "visible"/u);
  assert.match(discovery, /60_000/u);
  assert.match(discovery, /window\.clearInterval\(interval\)/u);
  assert.match(discovery, /startRefresh\(\(\) => router\.refresh\(\)\)/u);
  assert.match(discovery, /disabled=\{refreshing\}/u);
  assert.match(discovery, /a reservation\s+or hold\./u);
  assert.match(page, /dynamic = "force-dynamic"/u);
  assert.match(page, /getPublicBookingMapSnapshot\(/u);
});
