import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("map upload, activation and publication use valid audit subjects", () => {
  const map = source("lib/map-images/postgres.mjs");
  const subjects = [...map.matchAll(/subjectType: "([^"]+)"/gu)];
  assert.equal(subjects.length, 3);
  for (const [, subject] of subjects) {
    assert.equal(subject, "campground.map.image_version");
    assert.match(subject, /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/u);
  }
});

test("guest receipt is read from scoped import evidence, not URL parameters", () => {
  const core = source("lib/build293/operational-guests.mjs");
  const receipt = core.slice(
    core.indexOf("export async function readOperationalGuestReceipt293"),
  );
  assert.match(receipt, /authorizeFolder293\(session\)/u);
  assert.match(receipt, /guest\.manage/u);
  assert.match(receipt, /begin read only/u);
  assert.match(receipt, /set local role icamp_app/u);
  assert.match(receipt, /sourceSha256/u);
  assert.match(receipt, /row\.fixtures === 192/u);
  const page = source(
    "app/workspaces/management/campgrounds/camp-rosevear-import/page.tsx",
  );
  assert.match(page, /guestReceipt\?\.complete/u);
  assert.match(page, /No upload needed/u);
});
