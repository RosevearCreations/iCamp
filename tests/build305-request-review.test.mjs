import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
test("305 staff submit the displayed event request version", () => {
  assert.match(
    read("app/workspaces/management/campgrounds/events/page.tsx"),
    /name="rowVersion"\s+value=\{request\.rowVersion\}/u,
  );
  assert.match(
    read("app/workspaces/management/campgrounds/events/actions.ts")
      .split("function reviewRecreationRequestAction")[1]
      .split("decision:")[0],
    /expectedRowVersion: Number\(field\(form, "rowVersion"\)\)/u,
  );
});
test("305 stale declines cannot overwrite another staff review", () => {
  const source = read("lib/recreation-events/postgres.mjs").split(
    "export async function reviewRecreationRequest(",
  )[1];
  const lock = source.indexOf("where id=$1 and campground_id=$2 for update");
  const check = source.indexOf(
    "Number(before.row_version) !== expectedRowVersion",
  );
  const update = source.indexOf(
    "update icamp_private.recreation_registration_requests",
  );
  assert.ok(lock > 0 && check > lock && update > check);
  assert.match(source, /Number\.isSafeInteger\(expectedRowVersion\)/u);
  assert.match(
    source,
    /where id=\$1 and campground_id=\$4 and row_version=\$5 returning id/u,
  );
  assert.match(source, /saved\.rowCount !== 1/u);
});
